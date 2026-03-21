import cron from 'node-cron';
import pino from 'pino';
import { getDatabase } from '../db/client';
import { scheduledJobs } from '../db/schema';
import { eq } from 'drizzle-orm';

const logger = pino();

export interface ScheduledJob {
  id: string;
  name: string;
  cronExpression: string;
  handler: () => Promise<void>;
  enabled: boolean;
}

export class Scheduler {
  private db = getDatabase();
  private jobs: Map<string, cron.ScheduledTask> = new Map();
  private handlers: Map<string, () => Promise<void>> = new Map();

  async registerJob(job: ScheduledJob): Promise<void> {
    try {
      await this.db.insert(scheduledJobs).values({
        name: job.name,
        cronExpression: job.cronExpression,
        enabled: job.enabled,
        lastRun: null,
        nextRun: this.calculateNextRun(job.cronExpression),
      });

      this.handlers.set(job.name, job.handler);

      if (job.enabled) {
        this.scheduleJob(job);
      }

      logger.info({ name: job.name, cron: job.cronExpression }, 'Job registered');
    } catch (error) {
      logger.error(error, 'Failed to register job');
      throw error;
    }
  }

  private scheduleJob(job: ScheduledJob): void {
    const task = cron.schedule(job.cronExpression, async () => {
      try {
        const startTime = new Date();
        logger.info({ name: job.name }, 'Job started');

        const handler = this.handlers.get(job.name);
        if (handler) {
          await handler();
        }

        const nextRun = this.calculateNextRun(job.cronExpression);
        await this.db
          .update(scheduledJobs)
          .set({
            lastRun: startTime,
            nextRun,
          })
          .where(eq(scheduledJobs.name, job.name));

        logger.info(
          { name: job.name, duration: new Date().getTime() - startTime.getTime() },
          'Job completed'
        );
      } catch (error) {
        logger.error(error, `Job failed: ${job.name}`);
      }
    });

    this.jobs.set(job.name, task);
  }

  async enableJob(name: string): Promise<void> {
    try {
      const jobs = await this.db
        .select()
        .from(scheduledJobs)
        .where(eq(scheduledJobs.name, name));

      if (jobs.length === 0) {
        throw new Error(`Job not found: ${name}`);
      }

      const job = jobs[0];
      const scheduledJob: ScheduledJob = {
        id: job.id,
        name: job.name,
        cronExpression: job.cronExpression,
        enabled: true,
        handler: this.handlers.get(name) || (async () => {}),
      };

      this.scheduleJob(scheduledJob);

      await this.db
        .update(scheduledJobs)
        .set({ enabled: true })
        .where(eq(scheduledJobs.name, name));

      logger.info({ name }, 'Job enabled');
    } catch (error) {
      logger.error(error, 'Failed to enable job');
      throw error;
    }
  }

  async disableJob(name: string): Promise<void> {
    try {
      const task = this.jobs.get(name);
      if (task) {
        task.stop();
        this.jobs.delete(name);
      }

      await this.db
        .update(scheduledJobs)
        .set({ enabled: false })
        .where(eq(scheduledJobs.name, name));

      logger.info({ name }, 'Job disabled');
    } catch (error) {
      logger.error(error, 'Failed to disable job');
      throw error;
    }
  }

  async getJobStatus(name: string): Promise<any> {
    try {
      const jobs = await this.db
        .select()
        .from(scheduledJobs)
        .where(eq(scheduledJobs.name, name));

      if (jobs.length === 0) {
        return null;
      }

      const job = jobs[0];
      return {
        name: job.name,
        cronExpression: job.cronExpression,
        enabled: job.enabled,
        lastRun: job.lastRun,
        nextRun: job.nextRun,
      };
    } catch (error) {
      logger.error(error, 'Failed to get job status');
      throw error;
    }
  }

  private calculateNextRun(cronExpression: string): Date {
    const interval = cron.parseExpression(cronExpression);
    return interval.next().toDate();
  }

  async stopAll(): Promise<void> {
    try {
      this.jobs.forEach((task) => {
        task.stop();
      });
      this.jobs.clear();
      logger.info('All jobs stopped');
    } catch (error) {
      logger.error(error, 'Failed to stop all jobs');
      throw error;
    }
  }

  async loadScheduledJobs(): Promise<void> {
    try {
      const dbJobs = await this.db.select().from(scheduledJobs);

      for (const dbJob of dbJobs) {
        const handler = this.handlers.get(dbJob.name);
        if (handler && dbJob.enabled) {
          const job: ScheduledJob = {
            id: dbJob.id,
            name: dbJob.name,
            cronExpression: dbJob.cronExpression,
            enabled: dbJob.enabled,
            handler,
          };
          this.scheduleJob(job);
        }
      }

      logger.info({ count: dbJobs.length }, 'Scheduled jobs loaded');
    } catch (error) {
      logger.error(error, 'Failed to load scheduled jobs');
      throw error;
    }
  }
}
