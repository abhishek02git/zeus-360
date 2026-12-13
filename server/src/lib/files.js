// Content-addressed file store for uploads and generated documents: uploads/<yyyy>/<sha256>.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { UPLOAD_DIR } from '../db.js';

export const ALLOWED_MIME = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'text/csv': 'csv',
};
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** Store a buffer; returns { file_path (relative), sha256, size }. Identical content is stored once. */
export function storeBuffer(buf, year = new Date().getUTCFullYear()) {
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  const rel = path.posix.join(String(year), sha256);
  const abs = path.join(UPLOAD_DIR, rel);
  if (!fs.existsSync(abs)) { fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, buf); }
  return { file_path: rel, sha256, size: buf.length };
}

export const absPath = rel => {
  const abs = path.resolve(UPLOAD_DIR, rel);
  if (!abs.startsWith(path.resolve(UPLOAD_DIR))) throw new Error('Bad path');
  return abs;
};

/** Stream a stored file as a download. */
export function sendStored(res, { file_path, file_name, mime }, inline = false) {
  res.setHeader('Content-Type', mime);
  const name = String(file_name || 'download');
  const ascii = name.normalize('NFKD').replace(/[^\x20-\x7E]/g, '-').replace(/["\\]/g, '');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`);
  fs.createReadStream(absPath(file_path)).pipe(res);
}
