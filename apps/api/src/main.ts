import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { existsSync } from 'node:fs';
import { assertSessionSecret } from './common/auth/session';
import { ProblemDetailsFilter } from './common/problem-details.filter';
import { serveWebApp } from './web-app';

// Optional apps/api/.env; real environment variables win.
if (existsSync('.env')) process.loadEnvFile('.env');

async function bootstrap() {
  assertSessionSecret();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:5173' });
  // Demo hosting: one service serves the API and the built web app.
  if (process.env.WEB_DIST) serveWebApp(app, process.env.WEB_DIST);
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  Logger.log(`API on http://localhost:${port}/api (data source: ${process.env.DATA_SOURCE ?? 'memory'})`, 'Bootstrap');
}

void bootstrap();
