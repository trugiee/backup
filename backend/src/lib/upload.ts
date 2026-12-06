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

/** Largest photo or video accepted in a chat message, in bytes. */
export const MAX_CHAT_MEDIA_BYTES = 25 * 1024 * 1024;

const CHAT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const CHAT_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];

const chatStorage = new CloudinaryStorage({
  cloudinary,
  params: async (_req: unknown, file: { mimetype: string }) => ({
    folder: 'ggallery/chat',
    resource_type: file.mimetype.startsWith('video/') ? 'video' : 'image',
  }),
} as any);

/** Photos and short videos sent inside a conversation. */
export const chatUpload = multer({
  storage: chatStorage,
  limits: { fileSize: MAX_CHAT_MEDIA_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (CHAT_IMAGE_TYPES.includes(file.mimetype) || CHAT_VIDEO_TYPES.includes(file.mimetype)) cb(null, true);
    else cb(new UploadRejectedError('Only JPG, PNG, GIF, WebP photos and MP4, WebM, MOV videos can be sent'));
  },
});

/**
 * True for a URL that points at a file in this app's own Cloudinary chat folder.
 * Messages may only attach media that went through the chat upload.
 */
export function isChatMediaUrl(url: unknown, type: unknown): boolean {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  if (!cloud || typeof url !== 'string' || (type !== 'image' && type !== 'video')) return false;
  return url.startsWith(`https://res.cloudinary.com/${cloud}/${type}/upload/`) && url.includes('/ggallery/chat/');
}

export default upload;
