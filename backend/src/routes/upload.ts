import { Router, Request, Response } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { authMiddleware } from '../middleware/auth';
import upload, { chatUpload } from '../lib/upload';

const router = Router();

// Uploads are the costly part of chat, so they get a tighter limit than text.
const chatUploadLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'You are uploading too quickly. Please wait a moment.' },
  keyGenerator: (req) => {
    const id = (req as Request & { user?: { id?: string } }).user?.id;
    return id ? `user:${id}` : ipKeyGenerator(req.ip ?? '');
  },
});

router.post('/upload/chat', authMiddleware, chatUploadLimiter, chatUpload.single('file'), (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'No file uploaded' });
    return;
  }
  res.status(201).json({
    url: req.file.path, // Cloudinary CDN URL
    type: req.file.mimetype.startsWith('video/') ? 'video' : 'image',
  });
});

router.post('/upload', authMiddleware, upload.single('image'), (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: 'No image file uploaded' });
    return;
  }
  const imageUrl = req.file.path; // Cloudinary CDN URL
  res.status(201).json({ imageUrl });
});

export default router;
