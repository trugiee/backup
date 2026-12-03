import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { authMiddleware, getUser, requireRole } from '../middleware/auth';
import prisma from '../lib/prisma';
import { pick } from '../lib/safeFields';
import { EDITABLE_PROFILE_FIELDS } from './exhibitors';

const router = Router();

// Public collector profile: no email, phone or address.
router.get('/collectors/:id/profile', async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const collector = await prisma.collector.findUnique({
      where: { id },
      select: { id: true, name: true, bio: true, profilePicture: true, createdAt: true },
    });
    if (!collector) { res.status(404).json({ error: 'Collector not found' }); return; }
    const soldArtworks = await prisma.soldArtwork.findMany({
      where: { collectorId: id },
      orderBy: { saleDate: 'desc' },
      select: { id: true, artworkTitle: true, salePrice: true, saleDate: true },
    });
    res.json({ collector, soldArtworks });
  } catch (error) {
    console.error('Error fetching collector profile:', error);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// A collector edits their own profile. Email and password have their own routes.
router.put('/collectors/:id', authMiddleware, requireRole('collector'), async (req: Request, res: Response) => {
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
    const collector = await prisma.collector.update({
      where: { id },
      data: data as Prisma.CollectorUpdateInput,
      select: { id: true, name: true, email: true, bio: true, profilePicture: true, phone: true, address: true },
    });
    res.json(collector);
  } catch (error) {
    console.error('Error updating collector:', error);
    res.status(500).json({ error: 'Failed to update collector' });
  }
});

export default router;
