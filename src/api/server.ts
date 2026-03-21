import express from 'express';
import { createExpressMiddleware } from '@trpc/server/adapters/express';
import { appRouter } from './router';
import pino from 'pino';
import { config } from '../config';

const logger = pino();

export function createApiServer() {
  const app = express();

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ limit: '10mb', extended: true }));

  app.use((req, res, next) => {
    logger.info({ method: req.method, path: req.path }, 'Request received');
    next();
  });

  app.use(
    '/trpc',
    createExpressMiddleware({
      router: appRouter,
    })
  );

  app.get('/health', (req, res) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    });
  });

  app.get('/metrics', (req, res) => {
    res.json({
      timestamp: new Date().toISOString(),
      memory: process.memoryUsage(),
      uptime: process.uptime(),
      nodeVersion: process.version,
    });
  });

  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    logger.error(err, 'Unhandled error');
    res.status(500).json({
      error: 'Internal server error',
      message: err.message,
    });
  });

  return app;
}

export async function startApiServer() {
  try {
    const app = createApiServer();
    const port = config.api.port;

    await new Promise<void>((resolve) => {
      app.listen(port, () => {
        logger.info({ port }, 'API server started');
        resolve();
      });
    });
  } catch (error) {
    logger.error(error, 'Failed to start API server');
    throw error;
  }
}
