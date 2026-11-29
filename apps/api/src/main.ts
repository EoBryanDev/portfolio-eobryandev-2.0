import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './configure-app';
import { parseEnv } from './env';
import { JsonLogger } from './observability/json-logger';

async function bootstrap(): Promise<void> {
  const env = parseEnv();
  const logger = new JsonLogger(env.otelServiceName, env.logLevel);
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
    logger,
  });
  configureApp(app);
  await app.listen(env.port, '0.0.0.0');
  logger.log(`Listening on 0.0.0.0:${env.port}`, 'Bootstrap');
}

bootstrap().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Startup failed');
  process.exit(1);
});
