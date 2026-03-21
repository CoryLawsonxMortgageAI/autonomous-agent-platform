import { mysqlTable, mysqlEnum, varchar, text, int, datetime, boolean, json, uniqueIndex, index } from 'drizzle-orm/mysql-core';
import { sql } from 'drizzle-orm';

// Agent Type Enum
const agentTypeEnum = mysqlEnum('agent_type', ['CODER', 'WATCHDOG', 'REVIEWER', 'SCOUT']);

// Task Status Enum
const taskStatusEnum = mysqlEnum('task_status', ['pending', 'in_progress', 'completed', 'failed', 'cancelled']);

// Task Type Enum
const taskTypeEnum = mysqlEnum('task_type', [
  'code_analysis',
  'code_generation',
  'security_scan',
  'deployment_fix',
  'test_generation',
  'code_review',
  'performance_optimization',
  'compliance_check',
  'documentation',
  'anomaly_detection',
]);

// Priority Enum
const priorityEnum = mysqlEnum('priority', ['low', 'medium', 'high', 'critical']);

// Agent Configuration Table
export const agents = mysqlTable('agents', {
  id: varchar('id', { length: 36 }).primaryKey(),
  type: agentTypeEnum.notNull(),
  name: varchar('name', { length: 100 }).notNull(),
  description: text('description'),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  lastHeartbeat: datetime('last_heartbeat').default(sql`CURRENT_TIMESTAMP`),
  config: json('config'),
  createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime('updated_at').default(sql`CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`),
});

// Task Table
export const tasks = mysqlTable(
  'tasks',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    parentTaskId: varchar('parent_task_id', { length: 36 }),
    agentId: varchar('agent_id', { length: 36 }).notNull(),
    type: taskTypeEnum.notNull(),
    status: taskStatusEnum.notNull().default('pending'),
    priority: priorityEnum.notNull().default('medium'),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    input: json('input'),
    output: json('output'),
    error: text('error'),
    result: json('result'),
    repositoryUrl: varchar('repository_url', { length: 500 }),
    branchName: varchar('branch_name', { length: 255 }),
    commitSha: varchar('commit_sha', { length: 40 }),
    prNumber: int('pr_number'),
    issueNumber: int('issue_number'),
    startedAt: datetime('started_at'),
    completedAt: datetime('completed_at'),
    estimatedDuration: int('estimated_duration'), // in seconds
    createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetime('updated_at').default(sql`CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`),
  },
  (table) => ({
    agentIdIdx: index('idx_agent_id').on(table.agentId),
    statusIdx: index('idx_status').on(table.status),
    parentTaskIdIdx: index('idx_parent_task_id').on(table.parentTaskId),
    typeIdx: index('idx_type').on(table.type),
  })
);

// Task Queue Table
export const taskQueue = mysqlTable(
  'task_queue',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    taskId: varchar('task_id', { length: 36 }).notNull(),
    agentType: agentTypeEnum.notNull(),
    priority: priorityEnum.notNull().default('medium'),
    position: int('position').notNull(),
    scheduledAt: datetime('scheduled_at'),
    executedAt: datetime('executed_at'),
    status: varchar('status', { length: 20 }).notNull().default('queued'),
    createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => ({
    taskIdIdx: index('idx_queue_task_id').on(table.taskId),
    agentTypeIdx: index('idx_queue_agent_type').on(table.agentType),
    statusIdx: index('idx_queue_status').on(table.status),
  })
);

// Repository Configuration Table
export const repositories = mysqlTable(
  'repositories',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    url: varchar('url', { length: 500 }).notNull(),
    owner: varchar('owner', { length: 255 }).notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description'),
    language: varchar('language', { length: 50 }),
    defaultBranch: varchar('default_branch', { length: 255 }).notNull().default('main'),
    isActive: boolean('is_active').notNull().default(true),
    webhookUrl: varchar('webhook_url', { length: 500 }),
    webhookId: varchar('webhook_id', { length: 100 }),
    config: json('config'),
    createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetime('updated_at').default(sql`CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`),
  },
  (table) => ({
    urlUnique: uniqueIndex('unique_repo_url').on(table.url),
    ownerNameUnique: uniqueIndex('unique_owner_name').on(table.owner, table.name),
  })
);

// Pull Request Table
export const pullRequests = mysqlTable(
  'pull_requests',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    repositoryId: varchar('repository_id', { length: 36 }).notNull(),
    prNumber: int('pr_number').notNull(),
    title: varchar('title', { length: 255 }).notNull(),
    description: text('description'),
    status: varchar('status', { length: 20 }).notNull(),
    headBranch: varchar('head_branch', { length: 255 }).notNull(),
    baseBranch: varchar('base_branch', { length: 255 }).notNull(),
    headSha: varchar('head_sha', { length: 40 }).notNull(),
    baseSha: varchar('base_sha', { length: 40 }).notNull(),
    author: varchar('author', { length: 255 }).notNull(),
    reviewStatus: varchar('review_status', { length: 20 }).notNull().default('pending'),
    comments: int('comments').notNull().default(0),
    reviewComments: int('review_comments').notNull().default(0),
    commits: int('commits').notNull().default(0),
    additions: int('additions').notNull().default(0),
    deletions: int('deletions').notNull().default(0),
    url: varchar('url', { length: 500 }).notNull(),
    createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetime('updated_at').default(sql`CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`),
  },
  (table) => ({
    repositoryIdIdx: index('idx_pr_repository_id').on(table.repositoryId),
    prNumberIdx: index('idx_pr_number').on(table.prNumber),
    statusIdx: index('idx_pr_status').on(table.status),
  })
);

// Code Review Table
export const codeReviews = mysqlTable(
  'code_reviews',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    prId: varchar('pr_id', { length: 36 }).notNull(),
    taskId: varchar('task_id', { length: 36 }).notNull(),
    reviewer: varchar('reviewer', { length: 255 }).notNull(),
    status: varchar('status', { length: 20 }).notNull(),
    summary: text('summary'),
    issues: json('issues'),
    suggestions: json('suggestions'),
    securityScores: json('security_scores'),
    performanceAnalysis: json('performance_analysis'),
    createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetime('updated_at').default(sql`CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`),
  },
  (table) => ({
    prIdIdx: index('idx_review_pr_id').on(table.prId),
    taskIdIdx: index('idx_review_task_id').on(table.taskId),
  })
);

// Deployment History Table
export const deployments = mysqlTable(
  'deployments',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    repositoryId: varchar('repository_id', { length: 36 }).notNull(),
    taskId: varchar('task_id', { length: 36 }).notNull(),
    version: varchar('version', { length: 50 }).notNull(),
    environment: varchar('environment', { length: 50 }).notNull(),
    status: varchar('status', { length: 20 }).notNull(),
    platform: varchar('platform', { length: 50 }).notNull(), // 'vercel', 'railway', etc.
    deploymentUrl: varchar('deployment_url', { length: 500 }),
    logUrl: varchar('log_url', { length: 500 }),
    commitSha: varchar('commit_sha', { length: 40 }).notNull(),
    duration: int('duration'), // in seconds
    errorMessage: text('error_message'),
    config: json('config'),
    startedAt: datetime('started_at').notNull(),
    completedAt: datetime('completed_at'),
    createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => ({
    repositoryIdIdx: index('idx_deploy_repository_id').on(table.repositoryId),
    taskIdIdx: index('idx_deploy_task_id').on(table.taskId),
    statusIdx: index('idx_deploy_status').on(table.status),
  })
);

// Agent Execution Log Table
export const executionLogs = mysqlTable(
  'execution_logs',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    agentId: varchar('agent_id', { length: 36 }).notNull(),
    taskId: varchar('task_id', { length: 36 }).notNull(),
    level: varchar('level', { length: 20 }).notNull(), // 'info', 'warning', 'error'
    message: text('message').notNull(),
    metadata: json('metadata'),
    createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => ({
    agentIdIdx: index('idx_log_agent_id').on(table.agentId),
    taskIdIdx: index('idx_log_task_id').on(table.taskId),
    levelIdx: index('idx_log_level').on(table.level),
  })
);

// Compliance Check Table
export const complianceChecks = mysqlTable(
  'compliance_checks',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    taskId: varchar('task_id', { length: 36 }).notNull(),
    repositoryId: varchar('repository_id', { length: 36 }).notNull(),
    checkType: varchar('check_type', { length: 100 }).notNull(),
    status: varchar('status', { length: 20 }).notNull(),
    result: json('result'),
    findings: json('findings'),
    score: int('score'),
    maxScore: int('max_score'),
    createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetime('updated_at').default(sql`CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`),
  },
  (table) => ({
    taskIdIdx: index('idx_compliance_task_id').on(table.taskId),
    repositoryIdIdx: index('idx_compliance_repository_id').on(table.repositoryId),
  })
);

// Scheduled Job Table
export const scheduledJobs = mysqlTable(
  'scheduled_jobs',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    name: varchar('name', { length: 255 }).notNull(),
    description: text('description'),
    cronExpression: varchar('cron_expression', { length: 100 }).notNull(),
    taskType: taskTypeEnum.notNull(),
    isActive: boolean('is_active').notNull().default(true),
    lastRunAt: datetime('last_run_at'),
    nextRunAt: datetime('next_run_at'),
    config: json('config'),
    createdAt: datetime('created_at').default(sql`CURRENT_TIMESTAMP`),
    updatedAt: datetime('updated_at').default(sql`CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP`),
  },
  (table) => ({
    nameUnique: uniqueIndex('unique_job_name').on(table.name),
  })
);
