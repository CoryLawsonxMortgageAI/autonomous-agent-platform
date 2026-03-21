import { db } from '../db/client';
import { agentTasksTable, deploymentEventsTable } from '../db/schema';
import { config } from '../config';
import { coderAgent } from './coder';
import { watchdogAgent } from './watchdog';
import { reviewerAgent } from './reviewer';
import { scoutAgent } from './scout';
import type { AgentTask, AgentType } from './types';
import { logger } from '../logger';

interface Task {
  id: string;
  type: string;
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
  repoName: string;
  prNumber?: number;
  issueNumber?: number;
  payload: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

interface AgentExecutionResult {
  success: boolean;
  message: string;
  data?: Record<string, unknown>;
  nextTasks?: AgentTask[];
}

export const orchestrator = {
  async initialize(): Promise<void> {
    logger.info('Orchestrator initializing');
    try {
      const agents = [coderAgent, watchdogAgent, reviewerAgent, scoutAgent];
      for (const agent of agents) {
        logger.info(`Agent ${agent.name} ready`);
      }
    } catch (error) {
      logger.error('Failed to initialize orchestrator', error);
      throw error;
    }
  },

  async processTask(task: Task): Promise<AgentExecutionResult> {
    logger.info(`Processing task ${task.id} of type ${task.type}`);
    
    try {
      await db.update(agentTasksTable)
        .set({ status: 'in_progress' })
        .where({ id: task.id });

      const agent = this.selectAgent(task.type);
      if (!agent) {
        throw new Error(`No agent found for task type: ${task.type}`);
      }

      if (!agent.canHandle(task.type)) {
        throw new Error(`Agent ${agent.name} cannot handle task type: ${task.type}`);
      }

      const result = await agent.execute(task as AgentTask);

      await db.update(agentTasksTable)
        .set({ 
          status: 'completed',
          updatedAt: new Date()
        })
        .where({ id: task.id });

      logger.info(`Task ${task.id} completed successfully`);
      
      return {
        success: true,
        message: `Task ${task.id} processed by ${agent.name}`,
        data: result,
        nextTasks: this.generateFollowupTasks(task, result)
      };
    } catch (error) {
      logger.error(`Task ${task.id} failed`, error);
      
      await db.update(agentTasksTable)
        .set({ 
          status: 'failed',
          updatedAt: new Date()
        })
        .where({ id: task.id });

      return {
        success: false,
        message: `Task ${task.id} failed: ${error instanceof Error ? error.message : String(error)}`
      };
    }
  },

  selectAgent(taskType: string): typeof coderAgent | typeof watchdogAgent | typeof reviewerAgent | typeof scoutAgent | null {
    switch (taskType) {
      case 'code_generation':
      case 'bug_fix':
      case 'feature_implementation':
        return coderAgent;
      case 'deploy_fix':
      case 'health_check':
        return watchdogAgent;
      case 'review':
      case 'code_quality_check':
        return reviewerAgent;
      case 'issue_triage':
      case 'security_scan':
        return scoutAgent;
      default:
        return null;
    }
  },

  async queueTask(
    repoName: string,
    taskType: string,
    payload: Record<string, unknown>,
    prNumber?: number,
    issueNumber?: number
  ): Promise<string> {
    const taskId = `task_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const task: Task = {
      id: taskId,
      type: taskType,
      status: 'pending',
      repoName,
      prNumber,
      issueNumber,
      payload,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    await db.insert(agentTasksTable).values({
      id: task.id,
      type: task.type,
      status: task.status,
      repoName: task.repoName,
      prNumber: task.prNumber,
      issueNumber: task.issueNumber,
      payload: JSON.stringify(task.payload),
      createdAt: task.createdAt,
      updatedAt: task.updatedAt
    });

    logger.info(`Task ${taskId} queued for ${repoName}`);
    return taskId;
  },

  async getPendingTasks(): Promise<Task[]> {
    const rows = await db.select().from(agentTasksTable)
      .where({ status: 'pending' });
    
    return rows.map(row => ({
      id: row.id,
      type: row.type,
      status: row.status as 'pending' | 'in_progress' | 'completed' | 'failed',
      repoName: row.repoName,
      prNumber: row.prNumber || undefined,
      issueNumber: row.issueNumber || undefined,
      payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    }));
  },

  generateFollowupTasks(
    parentTask: Task, 
    result: Record<string, unknown>
  ): AgentTask[] {
    const followupTasks: AgentTask[] = [];

    if (parentTask.type === 'code_generation' && result.prCreated) {
      followupTasks.push({
        id: `followup_${Date.now()}`,
        type: 'review',
        status: 'pending',
        repoName: parentTask.repoName,
        agentType: 'reviewer',
        payload: {
          prNumber: result.prNumber,
          triggerAgent: 'coder'
        }
      });
    }

    if (parentTask.type === 'review' && result.requiresChanges) {
      followupTasks.push({
        id: `followup_${Date.now()}`,
        type: 'code_generation',
        status: 'pending',
        repoName: parentTask.repoName,
        agentType: 'coder',
        payload: {
          prNumber: parentTask.prNumber,
          reviewComments: result.comments,
          triggerAgent: 'reviewer'
        }
      });
    }

    if (parentTask.type === 'issue_triage' && result.assignedAgent) {
      const agentType = result.assignedAgent as string;
      followupTasks.push({
        id: `followup_${Date.now()}`,
        type: this.mapAgentTypeToTaskType(agentType),
        status: 'pending',
        repoName: parentTask.repoName,
        agentType: agentType as AgentType,
        payload: {
          issueNumber: parentTask.issueNumber,
          category: result.category,
          severity: result.severity,
          triggerAgent: 'scout'
        }
      });
    }

    return followupTasks;
  },

  mapAgentTypeToTaskType(agentType: string): string {
    const mapping: Record<string, string> = {
      coder: 'code_generation',
      watchdog: 'deploy_fix',
      reviewer: 'code_quality_check',
      scout: 'security_scan'
    };
    return mapping[agentType] || 'code_generation';
  },

  async getTaskStatus(taskId: string): Promise<Task | null> {
    const rows = await db.select().from(agentTasksTable)
      .where({ id: taskId });
    
    if (rows.length === 0) return null;

    const row = rows[0];
    return {
      id: row.id,
      type: row.type,
      status: row.status as 'pending' | 'in_progress' | 'completed' | 'failed',
      repoName: row.repoName,
      prNumber: row.prNumber || undefined,
      issueNumber: row.issueNumber || undefined,
      payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt
    };
  }
};