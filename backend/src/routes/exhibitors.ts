import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { authMiddleware, getUser, requireRole } from '../middleware/auth';
import prisma from '../lib/prisma';
import { pick } from '../lib/safeFields';

const router = Router();

/** Profile fields a user may change on their own account. */
export const EDITABLE_PROFILE_FIELDS = ['name', 'bio', 'profilePicture', 'phone', 'address'] as const;

router.get('/exhibitors/:id/profile', async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const [exhibitor, ownedArtworks, contributedArtworks, achievements] = await Promise.all([
      prisma.exhibitor.findUnique({
        where: { id },
        select: { id: true, name: true, bio: true, profilePicture: true, email: true, createdAt: true },
      }),
      prisma.artwork.findMany({
        where: { exhibitorId: id, status: { not: 'Deleted' } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, title: true, imageUrl: true, media: true, price: true, status: true, type: true, yearCreated: true, attributes: true, createdAt: true },
      }),
      prisma.artwork.findMany({
        where: { contributors: { some: { exhibitorId: id } }, exhibitorId: { not: id }, status: { not: 'Deleted' } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, title: true, imageUrl: true, media: true, price: true, status: true, type: true, yearCreated: true, attributes: true, createdAt: true },
      }),
      prisma.achievement.findMany({
        where: { exhibitorId: id },
        orderBy: { year: 'desc' },
        select: { id: true, title: true, description: true, year: true, isVerified: true, proofImageUrl: true, proofLink: true },
      }),
    ]);
    if (!exhibitor) { res.status(404).json({ error: 'Exhibitor not found' }); return; }
    const artworks = [...ownedArtworks, ...contributedArtworks].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    res.json({ exhibitor, artworks, achievements });
  } catch (error) {
    console.error('Error fetching exhibitor profile:', error);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// Used by the contributor picker on the artwork forms.
router.get('/exhibitors', authMiddleware, async (_req: Request, res: Response) => {
  try {
    const exhibitors = await prisma.exhibitor.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true, profilePicture: true },
    });
    res.json(exhibitors);
  } catch (error) {
    console.error('Error fetching exhibitors:', error);
    res.status(500).json({ error: 'Failed to fetch exhibitors' });
  }
});

// An exhibitor edits their own profile. Email and password have their own routes.
router.put('/exhibitors/:id', authMiddleware, requireRole('exhibitor'), async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    if (id !== getUser(req).id) {
      res.status(403).json({ error: 'You can only edit your own profile' });
      return;
    }
    const data = pick(req.body, EDITABLE_PROFILE_FIELDS);
    if (data.name !== undefined && (typeof data.name !== 'string' || !data.name.trim())) {
      res.status(400).json({ error: 'Name is required' });
      return;
    }
    const exhibitor = await prisma.exhibitor.update({
      where: { id },
      data: data as Prisma.ExhibitorUpdateInput,
      select: { id: true, name: true, email: true, bio: true, profilePicture: true, phone: true, address: true },
    });
    res.json(exhibitor);
  } catch (error) {
    console.error('Error updating exhibitor:', error);
    res.status(500).json({ error: 'Failed to update exhibitor' });
  }
});

export default router;
