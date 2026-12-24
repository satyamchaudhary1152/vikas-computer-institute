import mongoose from 'mongoose';
import { AppError } from '../utils/AppError.js';

export function notFound(_req, _res, next) {
  next(new AppError(404, 'Route not found'));
}

export function errorHandler(error, _req, res, _next) {
  if (error?.name === 'ZodError') {
    return res.status(400).json({ success: false, error: 'Invalid request data', details: error.flatten() });
  }
  if (error instanceof mongoose.Error.ValidationError) {
    return res.status(400).json({ success: false, error: 'Validation failed', details: error.message });
  }
  if (error?.code === 11000) {
    return res.status(409).json({ success: false, error: 'A record with that value already exists' });
  }
  if (error?.name === 'MulterError') {
    const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return res.status(status).json({ success: false, error: status === 413 ? 'Uploaded file exceeds the configured size limit' : 'Invalid uploaded file request' });
  }
  const status = error instanceof AppError ? error.status : 500;
  if (status >= 500) console.error(error);
  return res.status(status).json({
    success: false,
    error: status === 500 ? 'An unexpected server error occurred' : error.message,
    ...(error.details ? { details: error.details } : {}),
  });
}
