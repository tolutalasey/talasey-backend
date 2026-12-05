import type { NestExpressApplication } from '@nestjs/platform-express';
import { giveRequestId } from './client-errors/request-id.js';

export function configureApp(app: NestExpressApplication) {
  app.enableShutdownHooks();
  app.disable('x-powered-by');
  // Railway sits in front, so the visitor's own address is the one it forwards.
  app.set('trust proxy', 1);
  app.set('query parser', 'extended');
  app.use(giveRequestId);
  app.useBodyParser('json', { limit: '2mb' });
  return app;
}
