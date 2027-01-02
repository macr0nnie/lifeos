import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { createDb } from '@lifeos/db';
import { AppModule } from './app.module';
import { loadConfig } from './config';
import { configureApp } from './setup';
import { ownKey } from './connections/secret';

export { AppModule } from './app.module';
export { loadConfig } from './config';
export { configureApp } from './setup';
export { PriceService } from './prices/price.service';
export { safeFetch, RefusedError } from './prices/safe-fetch';
export { extractPrice } from './prices/extract';
export { ConnectionsService, nextSync } from './connections/connections.service';
export { openSecret, ownKey, sealSecret } from './connections/secret';

async function bootstrap() {
  const cfg = loadConfig();
  // Without a key only Connections is off, so the rest of LifeOS still starts.
  cfg.CONNECTIONS_KEY ??= await ownKey(cfg.SECRETS_DIR).catch((e: Error) => { console.error(`Connections are off: ${e.message}`); return undefined; });
  const { db } = createDb(cfg.DATABASE_URL);
  const app = configureApp(await NestFactory.create(AppModule.create(cfg, db)));
  // The website reuses its connections to the API. If the API closed idle ones, a request sent at that moment would be lost.
  app.getHttpServer().keepAliveTimeout = 0;
  await app.listen(cfg.PORT, cfg.HOST);
}

if (require.main === module) void bootstrap();
