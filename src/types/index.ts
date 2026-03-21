import type { z } from 'zod';
import type { MortgageDataSchema, IncomeDataSchema } from '../utils/validators';

// ============================================================================
// Core Agent Types
// ============================================================================

export type AgentType = 'CODER' | 'WATCHDOG' | 'REVIEWER' | 'SCOUT';

export interface AgentMessage {
  agentType: AgentType;
  role: 'system' | 'user' | 'assistant';
  content: string;
  timestamp: Date;
  metadata?: Record<string, any>;
}

export interface AgentTask {
  id: string;
  type: AgentType;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'pending' | 'in_progress' | 'completed' | 'failed' | 'retrying';
  description: string;
  payload: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
  error?: string;
  retryCount: number;
  maxRetries: number;
}

export interface AgentResult {
  agentType: AgentType;
  success: boolean;
  output: string;
  metadata?: Record<string, any>;
  error?: string;
  executionTimeMs: number;
}

// ============================================================================
// AI Model Integration Types
// ============================================================================

export type ModelProvider = 'claude' | 'kimi' | 'gemini';

export interface AIMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface AIResponse {
  model: string;
  provider: ModelProvider;
  content: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  stopReason: string;
}

export interface ModelConfig {
  provider: ModelProvider;
  model: string;
  temperature: number;
  maxTokens: number;
  topP: number;
  apiKey: string;
}

// ============================================================================
// Mortgage Domain Types
// ============================================================================

export interface MortgageData extends z.infer<typeof MortgageDataSchema> {}

export interface IncomeData extends z.infer<typeof IncomeDataSchema> {}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  data?: Record<string, any>;
}

export interface FraudIndicator {
  type: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  recommendation: string;
}

export interface MortgageAnalysis {
  mortgageData: MortgageData;
  validationResult: ValidationResult;
  fraudIndicators: FraudIndicator[];
  dtiRatio: number;
  ltvRatio: number;
  monthlyPayment: number;
  approvalLikelihood: number;
  recommendations: string[];
}

// ============================================================================
// Database Types
// ============================================================================

export interface DBTask {
  id: string;
  agentType: AgentType;
  taskType: string;
  status: string;
  priority: string;
  payload: string;
  result?: string;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
  retryCount: number;
}

export interface DBLog {
  id: string;
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  context?: string;
  error?: string;
  createdAt: Date;
}

export interface DBMortgageAnalysis {
  id: string;
  mortgageData: string;
  validationResult: string;
  fraudIndicators: string;
  dtiRatio: number;
  ltvRatio: number;
  monthlyPayment: number;
  approvalLikelihood: number;
  recommendations: string;
  createdAt: Date;
  updatedAt: Date;
}

// ============================================================================
// API Types
// ============================================================================

export interface APIRequest {
  id: string;
  endpoint: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  payload?: Record<string, any>;
  headers?: Record<string, string>;
  timestamp: Date;
}

export interface APIResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  metadata?: {
    executionTimeMs: number;
    requestId: string;
  };
}

// ============================================================================
// Queue and Scheduling Types
// ============================================================================

export interface QueuedJob {
  id: string;
  taskType: string;
  payload: Record<string, any>;
  priority: number;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  createdAt: Date;
  processedAt?: Date;
  error?: string;
}

export interface ScheduledTask {
  id: string;
  name: string;
  description?: string;
  cronExpression: string;
  enabled: boolean;
  lastRunAt?: Date;
  nextRunAt: Date;
  handler: () => Promise<void>;
}

// ============================================================================
// Retry and Circuit Breaker Types
// ============================================================================

export interface RetryConfig {
  maxAttempts: number;
  initialDelayMs: number;
  maxDelayMs: number;
  multiplier: number;
  jitterFactor: number;
}

export interface CircuitBreakerState {
  status: 'closed' | 'open' | 'half-open';
  failureCount: number;
  successCount: number;
  lastFailureTime?: Date;
  lastSuccessTime?: Date;
}

// ============================================================================
// Logger Types
// ============================================================================

export interface LogEntry {
  timestamp: Date;
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
  context?: Record<string, any>;
  error?: Error | string;
}

// ============================================================================
// GitHub Integration Types
// ============================================================================

export interface GitHubPullRequest {
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed' | 'merged';
  author: string;
  createdAt: Date;
  updatedAt: Date;
  reviewComments?: GitHubComment[];
}

export interface GitHubComment {
  id: number;
  author: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface GitHubIssue {
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed';
  author: string;
  createdAt: Date;
  updatedAt: Date;
  labels: string[];
}

// ============================================================================
// Configuration Types
// ============================================================================

export interface AppConfig {
  env: 'development' | 'staging' | 'production';
  port: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  database: {
    host: string;
    port: number;
    user: string;
    password: string;
    database: string;
  };
  models: {
    claude: ModelConfig;
    kimi: ModelConfig;
    gemini: ModelConfig;
    defaultModel: ModelProvider;
  };
  queue: {
    maxConcurrent: number;
    checkIntervalMs: number;
  };
  scheduler: {
    enabled: boolean;
    checkIntervalMs: number;
  };
  github?: {
    token: string;
    owner: string;
    repo: string;
  };
}

// ============================================================================
// Error Types
// ============================================================================

export class AppError extends Error {
  constructor(
    public code: string,
    public statusCode: number,
    message: string,
    public context?: Record<string, any>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class ValidationError extends AppError {
  constructor(message: string, context?: Record<string, any>) {
    super('VALIDATION_ERROR', 400, message, context);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends AppError {
  constructor(message: string, context?: Record<string, any>) {
    super('NOT_FOUND', 404, message, context);
    this.name = 'NotFoundError';
  }
}

export class InternalError extends AppError {
  constructor(message: string, context?: Record<string, any>) {
    super('INTERNAL_ERROR', 500, message, context);
    this.name = 'InternalError';
  }
}
