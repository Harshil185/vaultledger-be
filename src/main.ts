import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import * as express from 'express';
import * as path from 'path';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.use(helmet({ contentSecurityPolicy: false }));
  app.enableCors();

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const config = new DocumentBuilder()
    .setTitle('VaultLedger API')
    .setDescription(
      'ACID double-entry payment ledger with deadlock-free SELECT FOR UPDATE locking, two-layer idempotency, transactional outbox relay, and Prometheus observability.',
    )
    .setVersion('1.0.0')
    .build();

  const document = SwaggerModule.createDocument(app, config);
  app.use('/assets', express.static(path.join(process.cwd(), 'public')));

  SwaggerModule.setup('docs', app, document, {
    customSiteTitle: 'VaultLedger API Docs',
    customfavIcon: '/assets/logo-icon.png',
  });

  const port = Number(process.env.PORT) || 4005;
  await app.listen(port, '0.0.0.0');
  console.log(`VaultLedger API running on http://localhost:${port}/docs`);
}

bootstrap();
