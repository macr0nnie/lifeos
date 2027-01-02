import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { checkDataKey, createDb, encryptOldData, useDataKey } from '@lifeos/db';
import { AppModule } from './app.module';
import { loadConfig } from './config';
import { configureApp } from './setup';
import { encryptOldFiles } from './common/uploads';
import { ownKey } from './connections/secret';

export { AppModule } from './app.module';
export { loadConfig } from './config';
export { configureApp } from './setup';
export { PriceService } from './prices/price.service';
export { safeFetch, RefusedError } from './prices/safe-fetch';
export { extractPrice } from './prices/extract';
export { ConnectionsService, nextSync } from './connections/connections.service';
export { encryptOldFiles } from './common/uploads';
export { openSecret, ownKey, sealSecret } from './connections/secret';

// An update that doesn't start goes back to the version before within a minute. That one may not know encryption, so old data waits until this one has stayed.
const ENCRYPT_AFTER_MS = 2 * 60_000;

async function bootstrap() {
  const cfg = loadConfig();
  // Without a key only Connections is off, so the rest of LifeOS still starts.
  cfg.CONNECTIONS_KEY ??= await ownKey(cfg.SECRETS_DIR).catch((e: Error) => { console.error(`Connections are off: ${e.message}`); return undefined; });
  useDataKey(await ownKey(cfg.SECRETS_DIR, 'data.key'));
  const { db } = createDb(cfg.DATABASE_URL);
  await checkDataKey(db).catch((cause) => { throw new Error(`LifeOS can't open its database with ${cfg.SECRETS_DIR}/data.key. If that file was lost or replaced, put back the one this data was saved with (docs/SECURITY.md, "The data key").`, { cause }); });
  const app = configureApp(await NestFactory.create(AppModule.create(cfg, db)));
  // The website reuses its connections to the API. If the API closed idle ones, a request sent at that moment would be lost.
  app.getHttpServer().keepAliveTimeout = 0;
  await app.listen(cfg.PORT, cfg.HOST);
  const log = new Logger('Encryption');
  setTimeout(() => void Promise.all([encryptOldData(db), encryptOldFiles(db, cfg.UPLOAD_DIR)])
    .then(([rows, files]) => { if (rows || files) log.log(`Encrypted ${rows} rows and ${files} files saved before`); }, (e) => log.error(e)), ENCRYPT_AFTER_MS).unref();
}

if (require.main === module) void bootstrap();
