import { initTRPC } from '@trpc/server';
import { z } from 'zod';
import { getDatabase } from '../db/client';
import { tasks, agents, deployments, codeReviews } from '../db/schema';
import { eq, desc } from 'drizzle-orm';
import pino from 'pino';

const logger = pino();
const t = initTRPC.create();

const db = getDatabase();

export const appRouter = t.router({
  tasks: t.router({
    list: t.procedure
      .input(z.object({ limit: z.number().default(10), offset: z.number().default(0) }).optional())
      .query(async ({ input }) => {
        try {
          const taskList = await db
            .select()
            .from(tasks)
            .orderBy(desc(tasks.createdAt))
            .limit(input?.limit || 10)
            .offset(input?.offset || 0);

          const total = await db.select({ count: tasks.id }).from(tasks);
          return { tasks: taskList, total: total.length };
        } catch (error) {
          logger.error(error, 'Failed to list tasks');
          throw error;
        }
      }),

    get: t.procedure
      .input(z.object({ id: z.string() }))
      .query(async ({ input }) => {
        try {
          const task = await db
            .select()
            .from(tasks)
            .where(eq(tasks.id, parseInt(input.id, 10)));

          return task[0] || null;
        } catch (error) {
          logger.error(error, 'Failed to get task');
          throw error;
        }
      }),

    create: t.procedure
      .input(
        z.object({
          type: z.string(),
          agentId: z.string(),
          priority: z.number().default(5),
          input: z.record(z.any()),
        })
      )
      .mutation(async ({ input }) => {
        try {
          const result = await db.insert(tasks).values({
            type: input.type,
            agentId: input.agentId,
            status: 'pending',
            priority: input.priority,
            input: JSON.stringify(input.input),
            createdAt: new Date(),
            updatedAt: new Date(),
          });

          return { id: result[0].insertId.toString() };
        } catch (error) {
          logger.error(error, 'Failed to create task');
          throw error;
        }
      }),

    update: t.procedure
      .input(
        z.object({
          id: z.string(),
          status: z.enum(['pending', 'in_progress', 'completed', 'failed', 'cancelled']).optional(),
          output: z.record(z.any()).optional(),
        })
      )
      .mutation(async ({ input }) => {
        try {
          await db
            .update(tasks)
            .set({
              status: input.status,
              output: input.output ? JSON.stringify(input.output) : undefined,
              updatedAt: new Date(),
            })
            .where(eq(tasks.id, parseInt(input.id, 10)));

          return { success: true };
        } catch (error) {
          logger.error(error, 'Failed to update task');
          throw error;
        }
      }),
  }),

  agents: t.router({
    list: t.procedure.query(async () => {
      try {
        const agentList = await db.select().from(agents);
        return agentList;
      } catch (error) {
        logger.error(error, 'Failed to list agents');
        throw error;
      }
    }),

    get: t.procedure
      .input(z.object({ id: z.string() }))
      .query(async ({ input }) => {
        try {
          const agent = await db
            .select()
            .from(agents)
            .where(eq(agents.id, input.id));

          return agent[0] || null;
        } catch (error) {
          logger.error(error, 'Failed to get agent');
          throw error;
        }
      }),

    stats: t.procedure
      .input(z.object({ id: z.string() }))
      .query(async ({ input }) => {
        try {
          const agentTasks = await db
            .select()
            .from(tasks)
            .where(eq(tasks.agentId, input.id));

          const completed = agentTasks.filter((t) => t.status === 'completed').length;
          const failed = agentTasks.filter((t) => t.status === 'failed').length;
          const inProgress = agentTasks.filter((t) => t.status === 'in_progress').length;

          return {
            totalTasks: agentTasks.length,
            completed,
            failed,
            inProgress,
            successRate: agentTasks.length > 0 ? (completed / agentTasks.length) * 100 : 0,
          };
        } catch (error) {
          logger.error(error, 'Failed to get agent stats');
          throw error;
        }
      }),
  }),

  deployments: t.router({
    list: t.procedure.query(async () => {
      try {
        const deploymentList = await db
          .select()
          .from(deployments)
          .orderBy(desc(deployments.createdAt))
          .limit(50);

        return deploymentList;
      } catch (error) {
        logger.error(error, 'Failed to list deployments');
        throw error;
      }
    }),

    get: t.procedure
      .input(z.object({ id: z.string() }))
      .query(async ({ input }) => {
        try {
          const deployment = await db
            .select()
            .from(deployments)
            .where(eq(deployments.id, parseInt(input.id, 10)));

          return deployment[0] || null;
        } catch (error) {
          logger.error(error, 'Failed to get deployment');
          throw error;
        }
      }),
  }),

  codeReviews: t.router({
    list: t.procedure
      .input(z.object({ agentId: z.string().optional() }).optional())
      .query(async ({ input }) => {
        try {
          let query = db.select().from(codeReviews);

          if (input?.agentId) {
            query = query.where(eq(codeReviews.agentId, input.agentId));
          }

          const reviews = await query.orderBy(desc(codeReviews.createdAt)).limit(50);
          return reviews;
        } catch (error) {
          logger.error(error, 'Failed to list code reviews');
          throw error;
        }
      }),

    get: t.procedure
      .input(z.object({ id: z.string() }))
      .query(async ({ input }) => {
        try {
          const review = await db
            .select()
            .from(codeReviews)
            .where(eq(codeReviews.id, parseInt(input.id, 10)));

          return review[0] || null;
        } catch (error) {
          logger.error(error, 'Failed to get code review');
          throw error;
        }
      }),
  }),

  health: t.procedure.query(async () => {
    try {
      return {
        status: 'ok',
        timestamp: new Date().toISOString(),
        database: 'connected',
      };
    } catch (error) {
      logger.error(error, 'Health check failed');
      return {
        status: 'error',
        timestamp: new Date().toISOString(),
        database: 'disconnected',
      };
    }
  }),
});

export type AppRouter = typeof appRouter;
