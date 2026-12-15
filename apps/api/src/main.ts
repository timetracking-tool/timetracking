import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { existsSync } from 'node:fs';
import { assertSessionSecret } from './common/auth/session';
import { ProblemDetailsFilter } from './common/problem-details.filter';

// Optional apps/api/.env; real environment variables win.
if (existsSync('.env')) process.loadEnvFile('.env');

async function bootstrap() {
  assertSessionSecret();
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new ProblemDetailsFilter());
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? 'http://localhost:5173' });
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  Logger.log(`API on http://localhost:${port}/api (data source: ${process.env.DATA_SOURCE ?? 'memory'})`, 'Bootstrap');
}

void bootstrap();
