import express from 'express';
import { config } from './config.js';
import { orchestrator } from './agents/orchestrator.js';
import { scheduler } from './queue/scheduler.js';
import { createRouter } from './api/router.js';
import { healthCheck } from './db/client.js';
import { logger } from './logger.js';

// ─── Banner ──────────────────────────────────────────────────────────
function printBanner(): void {
  console.log(`
  ╔══════════════════════════════════════════════════╗
  ║                                                  ║
  ║   ⬡  AUTONOMOUS AGENT PLATFORM                  ║
  ║      The Lawson Group · Mortgage Tech            ║
  ║                                                  ║
  ║   Agents:  CODER · WATCHDOG · REVIEWER · SCOUT   ║
  ║   AI:      Claude + Kimi 2.5 Hybrid               ║
  ║   Repos:   NightVault · Agenty · RefiVault · KM  ║
  ║                                                  ║
  ╚══════════════════════════════════════════════════╝
  `);
}

// ─── Main ────────────────────────────────────────────────────────────
async function main(): Promise<void> {
  printBanner();

  // 1. Verify database connection
  logger.info('Checking database connection...');
  const dbOk = await healthCheck();
  if (!dbOk) {
    logger.fatal('Database connection failed. Check DATABASE_URL.');
    process.exit(1);
  }
  logger.info('Database connected');
  // 2. Start Express API
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // CORS for dashboard
  app.use((_req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    if (_req.method === 'OPTIONS') {
      return res.sendStatus(200);
    }
    next();
  });

  // Mount API routes
  app.use('/api', createRouter());

  // Serve dashboard
  app.get('/', (_req, res) => {
    res.redirect('/dashboard');
  });

  app.listen(config.PORT, () => {
    logger.info({ port: config.PORT }, `API server listening on port ${config.PORT}`);
  });
  // 3. Start scheduler (cron jobs)
  scheduler.start();

  // 4. Start orchestrator (agent loop)
  await orchestrator.start();

  // 5. Graceful shutdown
  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down...');
    scheduler.stop();
    await orchestrator.stop();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  logger.info('All systems operational. Agents are autonomous.');
}

main().catch((err) => {
  logger.fatal({ err }, 'Failed to start');
  process.exit(1);
});