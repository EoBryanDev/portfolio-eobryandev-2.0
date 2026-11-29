import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { parseEnv } from './env';

async function bootstrap(): Promise<void> {
  const env = parseEnv();
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  configureApp(app);
  await app.listen(env.port, '0.0.0.0');
  new Logger('Bootstrap').log(`Listening on 0.0.0.0:${env.port}`);
}

bootstrap().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Startup failed');
  process.exit(1);
});
