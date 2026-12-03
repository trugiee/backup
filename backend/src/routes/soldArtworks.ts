import { Router, Request, Response } from 'express';
import { authMiddleware, requireRole } from '../middleware/auth';
import prisma from '../lib/prisma';
import { pick, publicCollectorSelect } from '../lib/safeFields';

// Sale records are kept by the admin. Collectors read their own through GET /my/sold-artworks.
const router = Router();

const SALE_FIELDS = ['collectorId', 'artworkId', 'artworkTitle', 'salePrice', 'saleDate', 'notes'] as const;
const saleIncludes = {
  collector: { select: publicCollectorSelect },
  artwork: { select: { id: true, title: true, imageUrl: true, exhibitorId: true } },
};

router.use('/sold-artworks', authMiddleware, requireRole('admin'));

router.get('/sold-artworks', async (_req: Request, res: Response) => {
  try {
    const sales = await prisma.soldArtwork.findMany({
      orderBy: { saleDate: 'desc' },
      include: saleIncludes,
    });
    res.json(sales);
  } catch (error) {
    console.error('Error fetching sold artworks:', error);
    res.status(500).json({ error: 'Failed to fetch sold artworks' });
  }
});

router.post('/sold-artworks', async (req: Request, res: Response) => {
  try {
    const sale = await prisma.soldArtwork.create({
      data: pick(req.body, SALE_FIELDS) as any,
      include: saleIncludes,
    });
    res.status(201).json(sale);
  } catch (error) {
    console.error('Error creating sold artwork record:', error);
    res.status(500).json({ error: 'Failed to create sold artwork record' });
  }
});

router.put('/sold-artworks/:id', async (req: Request, res: Response) => {
  try {
    const sale = await prisma.soldArtwork.update({
      where: { id: req.params.id as string },
      data: pick(req.body, SALE_FIELDS) as any,
      include: saleIncludes,
    });
    res.json(sale);
  } catch (error) {
    console.error('Error updating sold artwork record:', error);
    res.status(500).json({ error: 'Failed to update sold artwork record' });
  }
});

router.delete('/sold-artworks/:id', async (req: Request, res: Response) => {
  try {
    await prisma.soldArtwork.delete({ where: { id: req.params.id as string } });
    res.json({ message: 'Sold artwork record deleted' });
  } catch (error) {
    console.error('Error deleting sold artwork record:', error);
    res.status(500).json({ error: 'Failed to delete sold artwork record' });
  }
});

export default router;
