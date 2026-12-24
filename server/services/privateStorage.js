import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { AppError } from '../utils/AppError.js';

const maxUploadBytes = Math.min(20 * 1024 * 1024, Math.max(1, Number(process.env.MAX_UPLOAD_BYTES) || 10 * 1024 * 1024));
const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads'));
const acceptedTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

export const receiveFiles = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadBytes, files: 5, fields: 12, parts: 20 },
  fileFilter(_req, file, callback) {
    if (!acceptedTypes.has(file.mimetype)) return callback(new AppError(400, 'Only PDF, JPEG, PNG, and WebP files are accepted'));
    return callback(null, true);
  },
});

function detectMime(buffer) {
  if (buffer.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  return null;
}

export async function storeUploads(files = []) {
  const stored = [];
  try {
    await mkdir(uploadDirectory, { recursive: true });
    for (const file of files) {
      const mimeType = detectMime(file.buffer);
      if (!mimeType || mimeType !== file.mimetype) throw new AppError(400, 'Uploaded file contents do not match an allowed file type');
      const originalName = path.basename(String(file.originalname).replace(/\\/g, '/')).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 180);
      if (!originalName) throw new AppError(400, 'Uploaded file must have a valid filename');
      const storageKey = randomUUID();
      await writeFile(path.join(uploadDirectory, storageKey), file.buffer, { flag: 'wx', mode: 0o600 });
      stored.push({ storageKey, originalName, mimeType, size: file.size });
    }
    return stored;
  } catch (error) {
    await removeStoredFiles(stored);
    throw error;
  }
}

export async function readStoredFile(file) {
  if (!/^[0-9a-f-]{36}$/i.test(file.storageKey)) throw new AppError(404, 'Stored file is unavailable');
  try {
    return await readFile(path.join(uploadDirectory, path.basename(file.storageKey)));
  } catch (error) {
    if (error.code === 'ENOENT') throw new AppError(404, 'Stored file is unavailable');
    throw error;
  }
}

export async function removeStoredFiles(files = []) {
  for (const file of files) {
    if (!/^[0-9a-f-]{36}$/i.test(file.storageKey)) throw new AppError(400, 'Stored file identifier is invalid');
    try {
      await unlink(path.join(uploadDirectory, path.basename(file.storageKey)));
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.error('Unable to remove a private uploaded file', error);
        throw error;
      }
    }
  }
}
