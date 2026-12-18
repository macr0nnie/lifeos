import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { createDb } from '@lifeos/db';
import { AppModule } from './app.module';
import { loadConfig } from './config';
import { configureApp } from './setup';

export { AppModule } from './app.module';
export { loadConfig } from './config';
export { configureApp } from './setup';

async function bootstrap() {
  const cfg = loadConfig();
  const { db } = createDb(cfg.DATABASE_URL);
  const app = configureApp(await NestFactory.create(AppModule.create(cfg, db)));
  await app.listen(cfg.PORT, '0.0.0.0');
}

if (require.main === module) void bootstrap();
