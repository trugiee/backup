import { Router, Request, Response } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import prisma from '../lib/prisma';
import { AuthUser, verifySessionToken } from '../middleware/auth';
import { isChatMediaUrl } from '../lib/upload';

const router = Router();

const MAX_MESSAGE_LENGTH = 2000;

// Limit sending per account (falls back to the IP for requests without a valid token).
const sendLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'You are sending messages too quickly. Please wait a moment.' },
  keyGenerator: (req) => {
    try {
      const header = req.headers.authorization;
      if (header?.startsWith('Bearer ')) return `user:${verifySessionToken(header.slice('Bearer '.length)).id}`;
    } catch {
      // fall through to the IP key
    }
    return ipKeyGenerator(req.ip ?? '');
  },
});

type Media = { url: string; type: 'image' | 'video' };

/** Reads the text and optional photo/video of a new message, or says what is wrong. */
function readMessageBody(body: any): { error: string } | { content: string; media: Media | null } {
  const content = typeof body?.content === 'string' ? body.content.trim() : '';
  let media: Media | null = null;
  if (body?.mediaUrl != null || body?.mediaType != null) {
    if (!isChatMediaUrl(body.mediaUrl, body.mediaType)) return { error: 'Invalid attachment' };
    media = { url: body.mediaUrl, type: body.mediaType };
  }
  if (!content && !media) return { error: 'content is required' };
  if (content.length > MAX_MESSAGE_LENGTH) return { error: `Message is too long (max ${MAX_MESSAGE_LENGTH} characters)` };
  return { content, media };
}

/** The signed-in user, or null after sending 401. Same checks as authMiddleware. */
function auth(req: Request, res: Response): AuthUser | null {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) { res.status(401).json({ error: 'Unauthorized' }); return null; }
  try {
    return verifySessionToken(header.slice('Bearer '.length));
  } catch {
    res.status(401).json({ error: 'Invalid token' });
    return null;
  }
}

async function populateArtworks(messages: any[]) {
  const artworkIds = messages.filter(m => m.artworkId).map(m => m.artworkId);
  const artworks = artworkIds.length
    ? await prisma.artwork.findMany({ where: { id: { in: artworkIds } }, select: { id: true, title: true, imageUrl: true } })
    : [];
  const artworkMap = new Map(artworks.map(a => [a.id, a]));
  return messages.map(msg => ({
    ...msg,
    artwork: msg.artworkId ? artworkMap.get(msg.artworkId) || null : null
  }));
}

router.post('/messages', sendLimiter, async (req: Request, res: Response) => {
  const user = auth(req, res);
  if (!user) return;

  const { exhibitorId, artworkId, artworkType } = req.body ?? {};
  if (typeof exhibitorId !== 'string' || !exhibitorId) {
    res.status(400).json({ error: 'exhibitorId and content are required' });
    return;
  }
  const parsed = readMessageBody(req.body);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  try {
    const exhibitor = await prisma.exhibitor.findUnique({ where: { id: exhibitorId }, select: { id: true } });
    if (!exhibitor) {
      res.status(404).json({ error: 'Exhibitor not found' });
      return;
    }
    if (artworkId) {
      const artwork = await prisma.artwork.findUnique({ where: { id: String(artworkId) }, select: { id: true } });
      if (!artwork) {
        res.status(404).json({ error: 'Artwork not found' });
        return;
      }
    }

    let collectorId = user.id;
    if (user.role === 'exhibitor') {
      // Artists message other artists through their collector account.
      if (!user.collectorId) {
        res.status(403).json({ error: 'This account cannot message artists' });
        return;
      }
      collectorId = user.collectorId;
    } else if (user.role === 'admin') {
      res.status(403).json({ error: 'Admins cannot send messages' });
      return;
    }

    const message = await prisma.message.create({
      data: {
        content: parsed.content,
        senderRole: 'collector',
        exhibitorId,
        collectorId,
        artworkId: artworkId || null,
        artworkType: artworkType || null,
        mediaUrl: parsed.media?.url ?? null,
        mediaType: parsed.media?.type ?? null,
      },
      include: { collector: { select: { id: true, name: true } }, exhibitor: { select: { id: true, name: true } } },
    });

    const [populated] = await populateArtworks([message]);
    const io = req.app.get('io');
    if (io) {
      io.to(exhibitorId).emit('newMessage', populated);
      io.to(collectorId).emit('newMessage', populated);
    }
    res.status(201).json(populated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

router.post('/messages/reply', sendLimiter, async (req: Request, res: Response) => {
  const user = auth(req, res);
  if (!user) return;
  if (user.role !== 'exhibitor') { res.status(403).json({ error: 'Only exhibitors can reply' }); return; }

  const { collectorId } = req.body ?? {};
  if (typeof collectorId !== 'string' || !collectorId) {
    res.status(400).json({ error: 'collectorId and content are required' });
    return;
  }
  const parsed = readMessageBody(req.body);
  if ('error' in parsed) {
    res.status(400).json({ error: parsed.error });
    return;
  }

  try {
    // Exhibitors may only reply inside a conversation a collector started.
    const started = await prisma.message.findFirst({
      where: { exhibitorId: user.id, collectorId, senderRole: 'collector' },
      select: { id: true },
    });
    if (!started) {
      res.status(403).json({ error: 'You can only reply to collectors who have messaged you' });
      return;
    }

    const message = await prisma.message.create({
      data: {
        content: parsed.content,
        senderRole: 'exhibitor',
        exhibitorId: user.id,
        collectorId,
        mediaUrl: parsed.media?.url ?? null,
        mediaType: parsed.media?.type ?? null,
      },
      include: { collector: { select: { id: true, name: true } }, exhibitor: { select: { id: true, name: true } } },
    });
    
    const [populated] = await populateArtworks([message]);
    const io = req.app.get('io');
    if (io) {
      io.to(collectorId).emit('newMessage', populated);
      io.to(user.id).emit('newMessage', populated);
    }
    res.status(201).json(populated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to send reply' });
  }
});

router.get('/messages/conversation/:exhibitorId', async (req: Request, res: Response) => {
  const user = auth(req, res);
  if (!user) return;

  let collectorId = user.id;
  if (user.role === 'exhibitor' && user.collectorId) collectorId = user.collectorId;

  try {
    const messages = await prisma.message.findMany({
      where: { exhibitorId: req.params.exhibitorId as string, collectorId },
      orderBy: { createdAt: 'asc' },
      include: {
        collector: { select: { id: true, name: true, profilePicture: true } },
        exhibitor: { select: { id: true, name: true, profilePicture: true } },
      },
    });
    const populated = await populateArtworks(messages);
    res.json(populated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

router.get('/messages/my-conversations', async (req: Request, res: Response) => {
  const user = auth(req, res);
  if (!user) return;

  const collectorId = user.collectorId || user.id;

  try {
    const messages = await prisma.message.findMany({
      where: { collectorId },
      orderBy: { createdAt: 'desc' },
      include: {
        exhibitor: { select: { id: true, name: true, profilePicture: true } },
        collector: { select: { id: true, name: true } },
      },
    });

    const populated = await populateArtworks(messages);

    const threads: Record<string, any> = {};
    for (const msg of populated) {
      if (!threads[msg.exhibitorId]) {
        threads[msg.exhibitorId] = { exhibitor: msg.exhibitor, lastMessage: msg, unread: 0, messages: [] };
      }
      threads[msg.exhibitorId].messages.push(msg);
      if (msg.senderRole === 'exhibitor' && !msg.readAt) threads[msg.exhibitorId].unread += 1;
    }
    for (const t of Object.values(threads)) {
      t.messages.sort((a: any, b: any) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    }

    res.json(Object.values(threads));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch conversations' });
  }
});

/**
 * Marks the other person's messages in one conversation as read.
 * Send { exhibitorId } when chatting as a buyer, or { collectorId } when replying as an exhibitor.
 */
router.post('/messages/read', async (req: Request, res: Response) => {
  const user = auth(req, res);
  if (!user) return;
  if (user.role === 'admin') { res.status(403).json({ error: 'Admins have no conversations' }); return; }

  const { exhibitorId, collectorId } = req.body ?? {};
  try {
    let where;
    if (typeof collectorId === 'string' && collectorId) {
      if (user.role !== 'exhibitor') { res.status(403).json({ error: 'Only exhibitors can read buyer chats' }); return; }
      where = { exhibitorId: user.id, collectorId, senderRole: 'collector', readAt: null };
    } else if (typeof exhibitorId === 'string' && exhibitorId) {
      const ownCollectorId = user.role === 'exhibitor' ? user.collectorId : user.id;
      if (!ownCollectorId) { res.status(403).json({ error: 'This account has no buyer chats' }); return; }
      where = { exhibitorId, collectorId: ownCollectorId, senderRole: 'exhibitor', readAt: null };
    } else {
      res.status(400).json({ error: 'exhibitorId or collectorId is required' });
      return;
    }
    const { count } = await prisma.message.updateMany({ where, data: { readAt: new Date() } });
    res.json({ updated: count });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to mark messages as read' });
  }
});

router.get('/messages/inbox', async (req: Request, res: Response) => {
  const user = auth(req, res);
  if (!user) return;
  if (user.role !== 'exhibitor') { res.status(403).json({ error: 'Exhibitors only' }); return; }

  try {
    const messages = await prisma.message.findMany({
      where: { exhibitorId: user.id },
      orderBy: { createdAt: 'desc' },
      include: {
        collector: { select: { id: true, name: true, profilePicture: true, email: true, bio: true, phone: true, createdAt: true } },
        exhibitor: { select: { id: true, name: true } },
      },
    });

    const populated = await populateArtworks(messages);

    const threads: Record<string, any> = {};
    for (const msg of populated) {
      if (!threads[msg.collectorId]) {
        threads[msg.collectorId] = { collector: msg.collector, lastMessage: msg, unread: 0, messages: [] };
      }
      threads[msg.collectorId].messages.push(msg);
      if (msg.senderRole === 'collector' && !msg.readAt) threads[msg.collectorId].unread += 1;
    }

    for (const t of Object.values(threads)) {
      t.messages.sort((a: any, b: any) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    }

    res.json(Object.values(threads));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch inbox' });
  }
});

export default router;
