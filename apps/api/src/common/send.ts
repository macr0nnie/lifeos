import { createReadStream } from 'node:fs';
import type { Response } from 'express';

function fileHeaders(res: Response, fileName: string, mime: string) {
  const inline = mime.startsWith('image/') || mime === 'application/pdf' || mime.startsWith('text/');
  res.setHeader('content-type', mime.startsWith('text/') ? 'text/plain; charset=utf-8' : mime);
  res.setHeader('content-disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  res.setHeader('cache-control', 'private, max-age=3600');
  res.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'");
}
export function sendFile(res: Response, path: string, fileName: string, mime: string) {
  fileHeaders(res, fileName, mime);
  createReadStream(path).on('error', () => res.status(404).end()).pipe(res);
}
export function sendBytes(res: Response, bytes: Buffer, fileName: string, mime: string) {
  fileHeaders(res, fileName, mime);
  res.end(bytes);
}
