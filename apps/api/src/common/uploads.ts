import { BadRequestException } from '@nestjs/common';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import { isSealedFile, openFile, schema, sealFile, type Db } from '@lifeos/db';
import { isImage, uploadType } from '@lifeos/shared';

const { attachments } = schema;
export interface Upload { originalname: string; mimetype: string; size: number; buffer: Buffer }
export const FILE = { id: attachments.id, entity: attachments.entity, entityId: attachments.entityId, fileName: attachments.fileName, mime: attachments.mime, sizeBytes: attachments.sizeBytes, createdAt: attachments.createdAt };

// Multer reads names as latin1.
export const uploadName = (file: Upload) => Buffer.from(file.originalname, 'latin1').toString('utf8').replace(/[\\/\0]/g, '_').slice(0, 200);

// Allowed types only, checked against their first bytes, kept encrypted on the server's disk.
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
  await writeFile(join(dir, id), sealFile(file.buffer));
  const [row] = await db.insert(attachments).values({ id, userId, entity, entityId, fileName: name, mime, sizeBytes: file.size, storagePath: join(userId, id) }).returning(FILE);
  return row!;
}

/** A stored file as it was uploaded, or null when it isn't on the disk. */
export const readUpload = (uploadDir: string, path: string) => readFile(resolve(uploadDir, path)).then(openFile, (e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });

/** Encrypts the files that were stored before LifeOS did that. Answers how many. */
export async function encryptOldFiles(db: Db, uploadDir: string) {
  let changed = 0;
  for (const { id, path } of await db.select({ id: attachments.id, path: attachments.storagePath }).from(attachments)) {
    const file = resolve(uploadDir, path);
    const bytes = await readFile(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    if (!bytes || isSealedFile(bytes)) continue;
    // Complete before it takes the old one's place, so stopping halfway loses nothing.
    await writeFile(`${file}.new`, sealFile(bytes));
    await rename(`${file}.new`, file);
    changed++;
    if (!(await db.$count(attachments, eq(attachments.id, id)))) await rm(file, { force: true }); // deleted meanwhile
  }
  return changed;
}
