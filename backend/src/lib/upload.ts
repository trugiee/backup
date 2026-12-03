import { v2 as cloudinary } from 'cloudinary';
import { CloudinaryStorage } from 'multer-storage-cloudinary';
import multer from 'multer';

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

/** Largest file accepted, in bytes. Every upload in the app is an image. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** An upload refused before it reaches Cloudinary (for example, not an image). */
export class UploadRejectedError extends Error {}

const storage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: 'ggallery',
    allowed_formats: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
    resource_type: 'image',
  } as any,
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new UploadRejectedError('Only image files can be uploaded'));
  },
});

export default upload;
