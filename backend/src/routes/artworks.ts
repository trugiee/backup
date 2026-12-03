import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { authMiddleware, getUser, requireRole } from '../middleware/auth';
import prisma from '../lib/prisma';
import { sendEmail, buildNotificationEmail, escapeHtml } from '../lib/mail';
import { artworkIncludes, pick } from '../lib/safeFields';

const router = Router();

/** Fields an exhibitor may change on their own artwork. `exhibitorId` is never one of them. */
const EDITABLE_ARTWORK_FIELDS = [
  'title', 'type', 'style', 'description', 'price', 'imageUrl', 'media', 'status', 'yearCreated', 'attributes',
] as const;

/** Statuses only the server sets: deleting goes through DELETE, and new listings start unpaid. */
const RESERVED_STATUSES = ['Deleted', 'Pending Payment'];

/** True if the value is a list of ids (strings). An empty list counts. */
export function isIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string' && v.length > 0);
}

router.get('/artworks', authMiddleware, async (_req: Request, res: Response) => {
  try {
    const artworks = await prisma.artwork.findMany({
      where: { status: { notIn: ['Pending Payment', 'Deleted'] } },
      orderBy: { createdAt: 'desc' },
      include: artworkIncludes,
    });
    res.json(artworks);
  } catch (error) {
    console.error('Error fetching artworks:', error);
    res.status(500).json({ error: 'Failed to fetch artworks' });
  }
});

router.get('/artworks/:id', authMiddleware, async (req: Request, res: Response) => {
  try {
    const artwork = await prisma.artwork.findUnique({
      where: { id: req.params.id as string },
      include: artworkIncludes,
    });
    if (!artwork) {
      res.status(404).json({ error: 'Artwork not found' });
      return;
    }
    res.json(artwork);
  } catch (error) {
    console.error('Error fetching artwork:', error);
    res.status(500).json({ error: 'Failed to fetch artwork' });
  }
});

// New artworks are created only through POST /payments/confirm-and-create, after the listing fee.

router.put('/artworks/:id', authMiddleware, requireRole('exhibitor'), async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const user = getUser(req);

    const existing = await prisma.artwork.findUnique({
      where: { id },
      select: { status: true, title: true, exhibitorId: true },
    });
    if (!existing || existing.status === 'Deleted') { res.status(404).json({ error: 'Artwork not found' }); return; }
    if (existing.exhibitorId !== user.id) {
      res.status(403).json({ error: 'You can only edit your own artworks' });
      return;
    }

    const data = pick(req.body, EDITABLE_ARTWORK_FIELDS);
    if (typeof data.status === 'string' && RESERVED_STATUSES.includes(data.status)) {
      res.status(400).json({ error: `Status cannot be set to "${data.status}" here` });
      return;
    }
    const rawContributorIds: unknown = req.body?.contributorIds;
    if (rawContributorIds !== undefined && !isIdList(rawContributorIds)) {
      res.status(400).json({ error: 'contributorIds must be a list of exhibitor ids' });
      return;
    }
    const contributorIds = rawContributorIds as string[] | undefined;

    const artwork = await prisma.$transaction(async (tx) => {
      if (contributorIds !== undefined) {
        await tx.artworkContributor.deleteMany({ where: { artworkId: id } });
        const others = [...new Set(contributorIds)].filter((cId) => cId !== user.id);
        if (others.length > 0) {
          await tx.artworkContributor.createMany({
            data: others.map((exhibitorId) => ({ artworkId: id, exhibitorId })),
          });
        }
      }
      return tx.artwork.update({
        where: { id },
        data: data as Prisma.ArtworkUpdateInput,
        include: artworkIncludes,
      });
    });

    if (artwork.status === 'Sold' && existing.status !== 'Sold') {
      const interestedCollectors = await prisma.message.findMany({
        where: { artworkId: id, senderRole: 'collector' },
        select: { collectorId: true },
        distinct: ['collectorId'],
      });

      if (interestedCollectors.length > 0) {
        await prisma.notification.createMany({
          data: interestedCollectors.map(c => ({
            title: 'Artwork Sold',
            message: `The artwork "${artwork.title}" is sold.`,
            target: 'user',
            userId: c.collectorId,
          })),
        });

        // Send email to interested collectors
        try {
          const collectors = await prisma.collector.findMany({
            where: { id: { in: interestedCollectors.map(c => c.collectorId) } },
            select: { email: true, name: true },
          });
          const { subject, html } = buildNotificationEmail(
            'Artwork Sold',
            `The artwork "${escapeHtml(artwork.title)}" that you were interested in has been sold.`,
          );
          await sendEmail(collectors.map(c => c.email!).filter(Boolean), subject, html);
        } catch (err) {
          console.error('Failed to send sold artwork emails:', err);
        }
      }
    }

    res.json(artwork);
  } catch (error) {
    console.error('Error updating artwork:', error);
    res.status(500).json({ error: 'Failed to update artwork' });
  }
});

router.delete('/artworks/:id', authMiddleware, requireRole('exhibitor'), async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const artwork = await prisma.artwork.findUnique({
      where: { id },
      select: { id: true, status: true, exhibitorId: true },
    });
    if (!artwork || artwork.status === 'Deleted') { res.status(404).json({ error: 'Artwork not found' }); return; }
    if (artwork.exhibitorId !== getUser(req).id) {
      res.status(403).json({ error: 'You can only delete your own artworks' });
      return;
    }
    if (artwork.status === 'Sold') {
      res.status(400).json({ error: 'Cannot delete a sold artwork' });
      return;
    }
    if (artwork.status === 'Pending Payment') {
      res.status(400).json({ error: 'Cannot delete an artwork with a pending payment' });
      return;
    }
    await prisma.artwork.update({
      where: { id },
      data: { status: 'Deleted' }
    });
    res.json({ message: 'Artwork deleted' });
  } catch (error) {
    console.error('Error deleting artwork:', error);
    res.status(500).json({ error: 'Failed to delete artwork' });
  }
});

export default router;
