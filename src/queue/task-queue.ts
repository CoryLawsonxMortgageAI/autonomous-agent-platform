import { getDatabase } from '../db/client';
import { tasks, taskQueue, taskStatusEnum, taskTypeEnum } from '../db/schema';
import { eq, and, inArray } from 'drizzle-orm';
import pino from 'pino';

const logger = pino();

export interface QueuedTask {
  id: string;
  taskId: string;
  priority: number;
  retryCount: number;
  maxRetries: number;
  createdAt: Date;
  processedAt?: Date;
}

export interface TaskInput {
  type: 'code_analysis' | 'code_generation' | 'security_scan' | 'deployment_fix' | 'optimization' | 'documentation' | 'anomaly_detection' | 'compliance_check' | 'fraud_detection' | 'income_calculation';
  agentId: string;
  input: Record<string, any>;
}

export class TaskQueueManager {
  private db = getDatabase();
  private processingQueue: Set<string> = new Set();

  async enqueueTask(task: TaskInput, priority: number = 5): Promise<string> {
    try {
      const taskRecord = await this.db.insert(tasks).values({
        type: task.type,
        agentId: task.agentId,
        status: 'pending',
        priority,
        input: JSON.stringify(task.input),
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const taskId = taskRecord[0].insertId.toString();

      await this.db.insert(taskQueue).values({
        taskId,
        priority,
        retryCount: 0,
        maxRetries: 3,
        createdAt: new Date(),
      });

      logger.info({ taskId, type: task.type }, 'Task enqueued');
      return taskId;
    } catch (error) {
      logger.error(error, 'Failed to enqueue task');
      throw error;
    }
  }

  async getNextTask(): Promise<QueuedTask | null> {
    try {
      const queueItems = await this.db
        .select()
        .from(taskQueue)
        .orderBy(taskQueue.priority)
        .limit(1);

      if (queueItems.length === 0) {
        return null;
      }

      const queueItem = queueItems[0];
      
      if (this.processingQueue.has(queueItem.taskId)) {
        return null;
      }

      this.processingQueue.add(queueItem.taskId);

      await this.db
        .update(tasks)
        .set({ status: 'in_progress' })
        .where(eq(tasks.id, parseInt(queueItem.taskId, 10)));

      return {
        id: queueItem.id,
        taskId: queueItem.taskId,
        priority: queueItem.priority,
        retryCount: queueItem.retryCount,
        maxRetries: queueItem.maxRetries,
        createdAt: new Date(queueItem.createdAt),
        processedAt: queueItem.processedAt ? new Date(queueItem.processedAt) : undefined,
      };
    } catch (error) {
      logger.error(error, 'Failed to get next task');
      throw error;
    }
  }

  async completeTask(taskId: string, output: Record<string, any>): Promise<void> {
    try {
      const taskIdNum = parseInt(taskId, 10);

      await this.db
        .update(tasks)
        .set({
          status: 'completed',
          output: JSON.stringify(output),
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, taskIdNum));

      await this.db
        .delete(taskQueue)
        .where(eq(taskQueue.taskId, taskId));

      this.processingQueue.delete(taskId);
      logger.info({ taskId }, 'Task completed');
    } catch (error) {
      logger.error(error, 'Failed to complete task');
      throw error;
    }
  }

  async failTask(taskId: string, error: string): Promise<void> {
    try {
      const taskIdNum = parseInt(taskId, 10);
      const queueItem = await this.db
        .select()
        .from(taskQueue)
        .where(eq(taskQueue.taskId, taskId));

      if (queueItem.length === 0) {
        return;
      }

      const item = queueItem[0];

      if (item.retryCount < item.maxRetries) {
        await this.db
          .update(taskQueue)
          .set({
            retryCount: item.retryCount + 1,
            priority: item.priority - 1,
          })
          .where(eq(taskQueue.taskId, taskId));

        await this.db
          .update(tasks)
          .set({ status: 'pending' })
          .where(eq(tasks.id, taskIdNum));

        logger.info(
          { taskId, retryCount: item.retryCount + 1 },
          'Task requeued for retry'
        );
      } else {
        await this.db
          .update(tasks)
          .set({
            status: 'failed',
            output: JSON.stringify({ error }),
            updatedAt: new Date(),
          })
          .where(eq(tasks.id, taskIdNum));

        await this.db
          .delete(taskQueue)
          .where(eq(taskQueue.taskId, taskId));

        logger.error({ taskId }, 'Task failed after all retries');
      }

      this.processingQueue.delete(taskId);
    } catch (err) {
      logger.error(err, 'Failed to fail task');
      throw err;
    }
  }

  async getPendingTaskCount(): Promise<number> {
    try {
      const result = await this.db
        .select({ count: taskQueue.id })
        .from(taskQueue);

      return result.length;
    } catch (error) {
      logger.error(error, 'Failed to get pending task count');
      return 0;
    }
  }

  async clearTask(taskId: string): Promise<void> {
    try {
      await this.db
        .delete(taskQueue)
        .where(eq(taskQueue.taskId, taskId));

      this.processingQueue.delete(taskId);
    } catch (error) {
      logger.error(error, 'Failed to clear task');
      throw error;
    }
  }
}
