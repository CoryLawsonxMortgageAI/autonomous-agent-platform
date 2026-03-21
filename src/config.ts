import { z } from 'zod';

// ─── Environment Schema ──────────────────────────────────────────────
const envSchema = z.object({
  // Database
  DATABASE_URL: z.string().url(),

  // AI Providers
  ANTHROPIC_API_KEY: z.string().min(1),
  KIMI_API_KEY: z.string().min(1),

  // GitHub
  GITHUB_TOKEN: z.string().min(1),
  GITHUB_ORG: z.string().default('CoryLawsonxMortgageAI'),
  GITHUB_WEBHOOK_SECRET: z.string().optional(),

  // Deployment Platforms
  VERCEL_TOKEN: z.string().optional(),
  VERCEL_TEAM_ID: z.string().optional(),
  RAILWAY_TOKEN: z.string().optional(),

  // Agent Config
  AGENT_POLL_INTERVAL_MS: z.coerce.number().default(30_000),
  AGENT_MAX_CONCURRENT: z.coerce.number().default(3),
  AGENT_AUTO_MERGE: z.coerce.boolean().default(false),

  // Server
  PORT: z.coerce.number().default(3100),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error']).default('info'),
});

export type Env = z.infer<typeof envSchema>;

function loadConfig(): Env {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const missing = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    console.error(`\n❌ Missing or invalid environment variables:\n${missing.join('\n')}\n`);
    process.exit(1);
  }
  return result.data;
}
export const config = loadConfig();

// ─── Repository Registry ────────────────────────────────────────────
export type RepoConfig = {
  readonly id: string;
  readonly name: string;
  readonly fullName: string;
  readonly defaultBranch: string;
  readonly deployPlatform: 'vercel' | 'railway' | 'none';
  readonly deployProjectId: string | null;
  readonly stack: readonly string[];
  readonly agentCapabilities: readonly AgentCapability[];
  readonly priority: 'critical' | 'high' | 'medium' | 'low';
};

export type AgentCapability = 'coder' | 'watchdog' | 'reviewer' | 'scout';

export const REPOS: readonly RepoConfig[] = [
  {
    id: 'nightvault',
    name: 'NightVault Mortgage OCR',
    fullName: 'CoryLawsonxMortgageAI/nightvault-mortgage-ocr',
    defaultBranch: 'main',
    deployPlatform: 'vercel',
    deployProjectId: null, // Set after first deploy
    stack: ['React 19', 'Node.js 22', 'Express', 'tRPC', 'Drizzle', 'MySQL', 'Tailwind'],
    agentCapabilities: ['coder', 'watchdog', 'reviewer', 'scout'],
    priority: 'critical',
  },  {
    id: 'agenty-layer',
    name: 'Agenty Layer Platform',
    fullName: 'CoryLawsonxMortgageAI/agenty-layer-platform',
    defaultBranch: 'main',
    deployPlatform: 'railway',
    deployProjectId: null,
    stack: ['TypeScript', 'Node.js', 'Agent SDK', 'tRPC', 'MySQL'],
    agentCapabilities: ['coder', 'watchdog', 'reviewer', 'scout'],
    priority: 'high',
  },
  {
    id: 'refivault',
    name: 'RefiVault',
    fullName: 'CoryLawsonxMortgageAI/RefiVault',
    defaultBranch: 'main',
    deployPlatform: 'vercel',
    deployProjectId: null,
    stack: ['React', 'TypeScript', 'Tailwind', 'Node.js'],
    agentCapabilities: ['coder', 'reviewer', 'scout'],
    priority: 'medium',
  },
  {
    id: 'km-tech',
    name: 'KM Technologies',
    fullName: 'CoryLawsonxMortgageAI/KM-Technologies',
    defaultBranch: 'main',
    deployPlatform: 'none',
    deployProjectId: null,
    stack: ['TypeScript', 'Node.js', 'React'],
    agentCapabilities: ['coder', 'reviewer', 'scout'],
    priority: 'medium',
  },
] as const;
// ─── AI Model Routing ────────────────────────────────────────────────
export const AI_ROUTING = {
  // Claude handles code generation, review, and architecture
  claude: {
    codeGeneration: 'claude-sonnet-4-6' as const,
    codeReview: 'claude-sonnet-4-6' as const,
    architecture: 'claude-opus-4-6' as const,
    quickAnalysis: 'claude-haiku-4-5-20251001' as const,
  },
  // Kimi 2.5 handles monitoring, triage, and data analysis
  kimi: {
    issueTriage: 'kimi-k2-0520' as const,
    deployAnalysis: 'kimi-k2-0520' as const,
    logParsing: 'kimi-k2-0520' as const,
    planning: 'kimi-k2-0520' as const,
  },
} as const;