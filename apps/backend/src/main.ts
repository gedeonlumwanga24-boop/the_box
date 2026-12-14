import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { uploadsDir } from './modules/admin/admin-upload.controller';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.use(
    helmet({
      // L'API et les médias (/uploads) sont consommés cross-origin par le frontend
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:4173';
  app.enableCors({
    origin: frontendUrl.split(',').map((o) => o.trim()),
    credentials: true,
  });
  app.useStaticAssets(uploadsDir, { prefix: '/uploads' });
  app.setGlobalPrefix('api/v1');
  await app.listen(process.env.PORT || 3001);
}
bootstrap();
