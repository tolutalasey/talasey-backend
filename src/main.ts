import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { ClientErrorsService } from './client-errors/client-errors.service.js';
import { REQUEST_ID_HEADER } from './client-errors/request-id.js';
import { APP_CONFIG } from './config/config.module.js';
import type { AppConfig } from './config/config.schema.js';
import { parseConfig } from './config/config.schema.js';
import { configureApp } from './configure-app.js';
import { runMigrations } from './database/migrate.js';
import { createOpenApiDocument } from './openapi.js';

// The database is brought up to date before the server takes any requests.
await runMigrations(parseConfig(process.env).DATABASE_URL);

const app = configureApp(
  await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true }),
);

// On a new deploy Railway asks the old server to stop. It finishes open requests, closes its
// connections and exits without an error, so the old deploy is not reported as crashed.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    void app.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  });
}

// Failures outside a request, such as a background job, are logged too instead of being lost.
const errorLog = app.get(ClientErrorsService);
process.on('unhandledRejection', (reason) => {
  void errorLog.record({
    area: 'server',
    page: 'background',
    message: reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason),
    detail: reason instanceof Error ? (reason.stack ?? null) : null,
  });
});

const config = app.get<AppConfig>(APP_CONFIG);
app.enableCors({
  origin: [config.WEB_URL, ...config.CORS_ORIGINS],
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  allowedHeaders: ['authorization', 'content-type', REQUEST_ID_HEADER],
  exposedHeaders: [REQUEST_ID_HEADER],
  maxAge: 600,
});
if (config.NODE_ENV !== 'production') {
  SwaggerModule.setup('docs', app, createOpenApiDocument(app));
}

await app.listen(config.PORT);
