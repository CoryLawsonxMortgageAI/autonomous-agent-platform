import type { Task, AgentLogEntry } from '../db/schema.js';

// ─── Agent Lifecycle ─────────────────────────────────────────────────
export type AgentType = 'coder' | 'watchdog' | 'reviewer' | 'scout';

export type AgentStatus = 'idle' | 'busy' | 'paused' | 'error' | 'offline';

export interface AgentContext {
  readonly taskId: string;
  readonly repoId: string;
  readonly repoFullName: string;
  readonly defaultBranch: string;
  readonly workDir: string;
  log: (level: AgentLogEntry['level'], message: string, data?: Record<string, unknown>) => void;
}

export interface AgentResult {
  readonly success: boolean;
  readonly summary: string;
  readonly branchName?: string;
  readonly prNumber?: number;
  readonly prUrl?: string;
  readonly filesChanged?: number;
  readonly linesAdded?: number;
  readonly linesRemoved?: number;
  readonly reviewScore?: number;
  readonly issuesFound?: number;
  readonly data?: Record<string, unknown>;
}

export interface AgentModule {
  readonly type: AgentType;
  readonly name: string;
  readonly description: string;
  canHandle(task: Task): boolean;
  execute(task: Task, ctx: AgentContext): Promise<AgentResult>;
}export const TASK_AGENT_MAP: Record<string, AgentType> = {
  feature: 'coder',
  bugfix: 'coder',
  refactor: 'coder',
  test: 'coder',
  docs: 'coder',
  review: 'reviewer',
  deploy_fix: 'watchdog',
  issue_triage: 'scout',
  security_scan: 'reviewer',
  tech_debt: 'scout',
} as const;

// ─── AI Provider Selection ──────────────────────────────────────────
export type AIProvider = 'claude' | 'kimi';

export const AGENT_AI_ROUTING: Record<AgentType, { provider: AIProvider; rationale: string }> = {
  coder: {
    provider: 'claude',
    rationale: 'Claude excels at code generation, understanding codebases, and producing strict TypeScript',
  },
  reviewer: {
    provider: 'claude',
    rationale: 'Claude catches security issues, type violations, and logic errors with high precision',
  },
  watchdog: {
    provider: 'kimi',
    rationale: 'Kimi 2.5 is fast and cost-effective for parsing logs, build output, and deploy status with 128K context',
  },
  scout: {
    provider: 'kimi',
    rationale: 'Kimi 2.5 handles issue triage, categorization, and planning with deep reasoning at high throughput',
  },
} as const;
// ─── Prompt Templates ───────────────────────────────────────────────
export const SYSTEM_IDENTITY = `You are an autonomous coding agent working for The Lawson Group, a mortgage technology organization led by Cory Lawson. You work on production mortgage tech codebases.

STRICT RULES:
- TypeScript strict mode: NEVER use 'any' types
- Use exhaustive switch statements with never checks
- All database queries must be parameterized (Drizzle ORM)
- Follow existing code patterns in the repository
- Mortgage domain: all business logic revolves around compliance, income/asset calculations, fraud detection
- UI must use high-contrast monochromatic themes (black, grey, silver)
- Always include proper error handling and logging
- Write meaningful commit messages
- Never commit secrets, .env files, or credentials`;