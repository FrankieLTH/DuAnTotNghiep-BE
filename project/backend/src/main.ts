import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import * as express from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Prefix toàn bộ API với /api
  app.setGlobalPrefix('api');

  // Enable CORS cho Frontend
  app.enableCors({
    origin: true,
    credentials: true,
  });

  // Middleware parse URL-encoded cho Webhook
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  // Pipeline Validation tự động transform DTO
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // Phục vụ Frontend build (SPA) khi chạy production trên cùng 1 Node.js runtime
  const frontendDistCandidates = [
    path.resolve(process.cwd(), '../frontend/dist'),
    path.resolve(process.cwd(), 'frontend/dist'),
  ];
  const frontendDistPath = frontendDistCandidates.find((dir) =>
    fs.existsSync(path.join(dir, 'index.html')),
  );
  if (frontendDistPath) {
    const expressApp = app.getHttpAdapter().getInstance();
    expressApp.use(express.static(frontendDistPath));
    expressApp.get('*', (req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
        return next();
      }
      return res.sendFile(path.join(frontendDistPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST;
  if (host) {
    await app.listen(port, host);
  } else {
    await app.listen(port);
  }
  console.log(`🚀 Homestay Backend API is running on: http://${host || 'localhost'}:${port}/api`);
}

bootstrap();
