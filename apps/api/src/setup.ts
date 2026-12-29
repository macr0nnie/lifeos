import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { CONFIG, type Config } from './config';

/** Shared by main.ts and the tests, so both run the same app. */
export function configureApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix('api/v1');
  (app as NestExpressApplication).set('trust proxy', app.get<Config>(CONFIG).TRUST_PROXY);
  (app as NestExpressApplication).useBodyParser('json', { limit: '6mb' }); // a long note
  app.use(helmet());
  app.use(cookieParser());
  app.enableShutdownHooks();
  return app;
}
