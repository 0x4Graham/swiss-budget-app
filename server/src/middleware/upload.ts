import multer from 'multer';
import { extname, resolve } from 'path';
import { mkdirSync } from 'fs';
import { randomUUID } from 'crypto';
import { AppError } from './error-handler.js';

const uploadDir = resolve('uploads');
mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const extension = extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${randomUUID()}${extension}`);
  },
});

export const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (_req, file, cb) => {
    const allowed = [
      'text/csv',
      'application/pdf',
      'text/plain',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
      'application/octet-stream',
    ];
    if (allowed.includes(file.mimetype) || file.originalname.match(/\.(csv|pdf|xlsx)$/i)) {
      cb(null, true);
    } else {
      cb(new AppError('UNSUPPORTED_FILE', 'Only CSV, PDF and XLSX files are allowed', 415));
    }
  },
});
