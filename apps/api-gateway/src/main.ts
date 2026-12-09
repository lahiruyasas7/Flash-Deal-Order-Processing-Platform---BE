import { ConsoleLogger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import type { GatewayEnvironment } from './config/environment.validation.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, new ExpressAdapter(), {
    bufferLogs: true,
  });
  app.useLogger(new ConsoleLogger({ json: true }));
  const config =
    app.get<ConfigService<GatewayEnvironment, true>>(ConfigService);
  app.enableCors({
    origin: config.get('AUTH_ALLOWED_ORIGINS'),
    credentials: true,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  });
  await app.listen(config.get('PORT'), '127.0.0.1');
}

void bootstrap();
