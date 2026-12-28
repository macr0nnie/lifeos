import { BadRequestException } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { schema, type Db } from '@lifeos/db';
import { isImage, uploadType } from '@lifeos/shared';

const { attachments } = schema;
export interface Upload { originalname: string; mimetype: string; size: number; buffer: Buffer }
export const FILE = { id: attachments.id, entity: attachments.entity, entityId: attachments.entityId, fileName: attachments.fileName, mime: attachments.mime, sizeBytes: attachments.sizeBytes, createdAt: attachments.createdAt };

// Multer reads names as latin1.
export const uploadName = (file: Upload) => Buffer.from(file.originalname, 'latin1').toString('utf8').replace(/[\\/\0]/g, '_').slice(0, 200);

// Allowed types only, checked against their first bytes, kept on the server's disk.
export async function storeUpload(db: Pick<Db, 'insert'>, uploadDir: string, userId: string, entity: string, entityId: string, file: Upload | undefined, imagesFor?: string) {
  if (!file) throw new BadRequestException({ code: 'bad_request', message: 'No file was sent' });
  const name = uploadName(file);
  const mime = uploadType(name, file.buffer);
  if (!mime || (imagesFor && !isImage(mime))) {
    throw new BadRequestException({ code: 'bad_request', message: imagesFor ? `${imagesFor} take PNG, JPG, GIF or WebP images` : 'Allowed: PDF, PNG, JPG, GIF, WebP, Markdown and text files' });
  }
  const id = crypto.randomUUID();
  const dir = resolve(uploadDir, userId);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, id), file.buffer);
  const [row] = await db.insert(attachments).values({ id, userId, entity, entityId, fileName: name, mime, sizeBytes: file.size, storagePath: join(userId, id) }).returning(FILE);
  return row!;
}
