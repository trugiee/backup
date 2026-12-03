import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { authMiddleware, getUser, requireRole } from '../middleware/auth';
import prisma from '../lib/prisma';
import { primaryFrontendUrl } from '../lib/config';
import { isIdList } from './artworks';

const router = Router();

const PAYMONGO_SECRET = process.env.PAYMONGO_SECRET_KEY || '';
const FRONTEND_URL = primaryFrontendUrl();
const LISTING_FEE = 5;
const LISTING_FEE_CENTAVOS = LISTING_FEE * 100;

function getPayMongoAuth(): string {
  return 'Basic ' + Buffer.from(PAYMONGO_SECRET + ':').toString('base64');
}

router.post('/payments/artwork-listing', authMiddleware, requireRole('exhibitor'), async (req: Request, res: Response) => {
  try {
    const user = getUser(req);

    const payment = await prisma.payment.create({
      data: {
        exhibitorId: user.id,
        amount: LISTING_FEE,
        status: 'pending',
      },
    });

    const admin = await prisma.admin.findFirst({ select: { paymentEnabled: true } });
    const paymentDisabled = admin?.paymentEnabled === false;

    if (!PAYMONGO_SECRET || PAYMONGO_SECRET.startsWith('sk_test_placeholder') || paymentDisabled) {
      await handleFreeListing(payment.id);
      res.json({ checkoutUrl: null, paymentId: payment.id, message: 'Ready (test mode)' });
      return;
    }

    const paymongoRes = await fetch('https://api.paymongo.com/v1/checkout_sessions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: getPayMongoAuth(),
      },
      body: JSON.stringify({
        data: {
          attributes: {
            amount: LISTING_FEE_CENTAVOS,
            currency: 'PHP',
            description: 'List an artwork on Ggallery',
            statement_descriptor: 'GGALLERY',
            payment_method_types: ['gcash', 'card'],
            success_url: `${FRONTEND_URL}/?listing=success&payment_id=${payment.id}`,
            cancel_url: `${FRONTEND_URL}/?listing=cancelled`,
            metadata: { payment_id: payment.id },
            line_items: [
              {
                amount: LISTING_FEE_CENTAVOS,
                currency: 'PHP',
                name: 'Artwork Listing Fee',
                quantity: 1,
              },
            ],
          },
        },
      }),
    });

    const paymongoData = await paymongoRes.json();

    if (!paymongoRes.ok) {
      await prisma.payment.update({ where: { id: payment.id }, data: { status: 'failed' } });
      res.status(502).json({ error: paymongoData.errors?.[0]?.detail || 'Payment gateway error' });
      return;
    }

    const checkoutUrl = paymongoData.data?.attributes?.checkout_url;
    const checkoutId = paymongoData.data?.id;

    await prisma.payment.update({
      where: { id: payment.id },
      data: { checkoutUrl, paymongoCheckoutId: checkoutId },
    });

    res.json({ checkoutUrl, paymentId: payment.id });
  } catch (err) {
    console.error('Checkout error:', err);
    res.status(500).json({ error: 'Failed to create checkout session' });
  }
});

async function handleFreeListing(paymentId: string) {
  await prisma.payment.update({
    where: { id: paymentId },
    data: { status: 'paid', paidAt: new Date() },
  });
}

/** Thrown inside the publish transaction when another request already used the payment. */
class PaymentAlreadyUsedError extends Error {}

/** Reply for a payment that already published an artwork: send that artwork back instead of making another. */
async function replyAlreadyPublished(res: Response, paymentId: string) {
  const used = await prisma.payment.findUnique({ where: { id: paymentId }, select: { artwork: true } });
  res.json({ artwork: used?.artwork ?? null, message: 'This payment already published an artwork.' });
}

router.post('/payments/confirm-and-create', authMiddleware, requireRole('exhibitor'), async (req: Request, res: Response) => {
  try {
    const user = getUser(req);
    const { paymentId, artworkData } = req.body ?? {};

    if (typeof paymentId !== 'string' || !artworkData || typeof artworkData !== 'object') {
      res.status(400).json({ error: 'paymentId and artworkData are required' });
      return;
    }
    if (typeof artworkData.title !== 'string' || !artworkData.title.trim() || typeof artworkData.type !== 'string' || !artworkData.type.trim()) {
      res.status(400).json({ error: 'Artwork title and type are required' });
      return;
    }
    const contributorIds: unknown = artworkData.contributorIds ?? [];
    if (!isIdList(contributorIds)) {
      res.status(400).json({ error: 'contributorIds must be a list of exhibitor ids' });
      return;
    }

    const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) {
      res.status(404).json({ error: 'Payment not found' });
      return;
    }
    if (payment.exhibitorId !== user.id) {
      res.status(403).json({ error: 'This payment belongs to another account' });
      return;
    }
    if (payment.artworkId) {
      await replyAlreadyPublished(res, paymentId);
      return;
    }

    if (payment.status !== 'paid') {
      if (payment.paymongoCheckoutId) {
        const pmRes = await fetch(`https://api.paymongo.com/v1/checkout_sessions/${payment.paymongoCheckoutId}`, {
          headers: { Authorization: getPayMongoAuth() },
        });
        const pmData = await pmRes.json();

        if (!pmRes.ok) {
          res.status(502).json({ error: 'Failed to verify payment with PayMongo' });
          return;
        }

        const pmPayments: any[] = pmData.data?.attributes?.payments || [];
        const paidPayment = pmPayments.find((p: any) => p.attributes?.status === 'paid');

        if (!paidPayment) {
          res.status(400).json({ error: 'Payment not yet completed' });
          return;
        }

        const paymongoPaymentId = paidPayment.id || null;
        await prisma.payment.update({
          where: { id: paymentId },
          data: { status: 'paid', paidAt: new Date(), paymongoPaymentId },
        });
      } else if (!PAYMONGO_SECRET || PAYMONGO_SECRET.startsWith('sk_test_placeholder')) {
        await handleFreeListing(paymentId);
      } else {
        res.status(400).json({ error: 'Payment not yet completed' });
        return;
      }
    }

    // Create the artwork and claim the payment together. The claim only succeeds while the
    // payment has no artwork, so two requests with the same payment make one artwork, not two.
    const others = [...new Set(contributorIds as string[])].filter((cId) => cId !== user.id);
    let artwork;
    try {
      artwork = await prisma.$transaction(async (tx) => {
        const created = await tx.artwork.create({
          data: {
            title: artworkData.title.trim(),
            type: artworkData.type.trim(),
            yearCreated: artworkData.yearCreated ? parseInt(artworkData.yearCreated, 10) || null : null,
            style: artworkData.style || null,
            description: artworkData.description || null,
            price: artworkData.price ? parseFloat(artworkData.price) : null,
            imageUrl: artworkData.imageUrl || null,
            media: Array.isArray(artworkData.media) ? artworkData.media : [],
            status: 'Available',
            attributes: artworkData.attributes || undefined,
            exhibitorId: user.id,
          },
        });

        if (others.length > 0) {
          await tx.artworkContributor.createMany({
            data: others.map((exhibitorId) => ({ artworkId: created.id, exhibitorId })),
          });
        }

        const claimed = await tx.payment.updateMany({
          where: { id: paymentId, exhibitorId: user.id, artworkId: null },
          data: { artworkId: created.id },
        });
        if (claimed.count === 0) throw new PaymentAlreadyUsedError();
        return created;
      });
    } catch (err) {
      if (err instanceof PaymentAlreadyUsedError) {
        await replyAlreadyPublished(res, paymentId);
        return;
      }
      throw err;
    }

    res.json({ artwork, message: 'Artwork published!' });
  } catch (err) {
    console.error('Confirm and create error:', err);
    res.status(500).json({ error: 'Failed to publish artwork' });
  }
});

// PayMongo signs each webhook: header "Paymongo-Signature: t=<ts>,te=<test sig>,li=<live sig>"
// where sig = HMAC-SHA256(webhook secret, `${t}.${raw body}`).
function isValidPaymongoSignature(req: Request): boolean {
  const secret = process.env.PAYMONGO_WEBHOOK_SECRET;
  const rawBody: Buffer | undefined = (req as any).rawBody;
  const header = req.headers['paymongo-signature'];
  if (!secret || !rawBody || typeof header !== 'string') return false;

  const parts: Record<string, string> = {};
  for (const part of header.split(',')) {
    const [k, ...v] = part.split('=');
    parts[k.trim()] = v.join('=').trim();
  }
  const timestamp = parts.t;
  if (!timestamp) return false;

  const livemode = req.body?.data?.attributes?.livemode === true;
  const provided = livemode ? parts.li : parts.te;
  if (!provided) return false;

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody.toString('utf8')}`)
    .digest('hex');

  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

router.post('/payments/webhook', async (req: Request, res: Response) => {
  try {
    if (!isValidPaymongoSignature(req)) {
      console.warn('Rejected PayMongo webhook with invalid or missing signature');
      res.status(401).json({ error: 'Invalid signature' });
      return;
    }

    const event = req.body;
    const eventType = event.data?.attributes?.type;

    if (eventType === 'checkout_session.payment.paid') {
      const checkoutSession = event.data?.attributes?.data;
      const metadata = checkoutSession?.attributes?.metadata || {};
      const paymentId = metadata.payment_id;

      if (!paymentId) {
        res.status(400).json({ error: 'Missing payment_id in metadata' });
        return;
      }

      const payments = checkoutSession?.attributes?.payments || [];
      const paymongoPaymentId = payments[0]?.id || null;

      await prisma.payment.update({
        where: { id: paymentId },
        data: { status: 'paid', paidAt: new Date(), paymongoPaymentId },
      });
    }

    res.status(200).json({ received: true });
  } catch (err) {
    console.error('Webhook error:', err);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

export default router;
