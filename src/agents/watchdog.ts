import type { AgentModule, AgentContext, AgentResult } from './types.js';
import type { Task } from '../db/schema.js';
import { REPOS } from '../config.js';
import { analyzeDeployment } from '../integrations/kimi.js';
import { getCheckRuns, getLatestCommit } from '../integrations/github.js';
import { db } from '../db/client.js';
import { deployEvents } from '../db/schema.js';
import { taskQueue } from '../queue/task-queue.js';
import { logger } from '../logger.js';

// ─── Watchdog Agent ──────────────────────────────────────────────────
// Powered by Kimi 2.5 — monitors deploys, CI/CD, auto-fixes build failures
export const watchdogAgent: AgentModule = {
  type: 'watchdog',
  name: 'WATCHDOG',
  description: 'Monitors deployments on Vercel/Railway, checks CI/CD health, auto-triggers fixes for build failures. Powered by Kimi 2.5.',

  canHandle(task: Task): boolean {
    return task.type === 'deploy_fix';
  },

  async execute(task: Task, ctx: AgentContext): Promise<AgentResult> {
    const repo = REPOS.find((r) => r.id === task.repoId);
    if (!repo) {
      return { success: false, summary: `Unknown repo: ${task.repoId}` };
    }

    ctx.log('info', `Running deploy health check: ${repo.name}`);

    // 1. Get latest commit and check runs from GitHub
    const latestCommit = await getLatestCommit(repo.fullName, repo.defaultBranch);
    if (!latestCommit) {
      return { success: true, summary: 'No commits found — repo may be empty' };
    }

    const checks = await getCheckRuns(repo.fullName, latestCommit.sha);
  // Analyze check runs
  const passedChecks = checkRuns.filter(c => c.conclusion === 'success').length;
  const failedChecks = checkRuns.filter(c => c.conclusion === 'failure').length;
  const pendingChecks = checkRuns.filter(c => !c.conclusion).length;

  context.log(`Deployment health: ${passedChecks} passed, ${failedChecks} failed, ${pendingChecks} pending`);

  // Record deployment event
  const deploymentEvent = await schema.deploymentEvents.insert({
    repo_id: repo.id,
    commit_sha: latestCommit.sha,
    status: failedChecks > 0 ? 'failed' : 'success',
    check_results: JSON.stringify({
      passed: passedChecks,
      failed: failedChecks,
      pending: pendingChecks,
      checks: checkRuns.map(c => ({
        name: c.name,
        status: c.status,
        conclusion: c.conclusion,
        url: c.html_url
      }))
    }),
    timestamp: new Date()
  });

  // If all checks pass, return success
  if (failedChecks === 0 && pendingChecks === 0) {
    return {
      success: true,
      summary: `Deployment healthy: all ${passedChecks} checks passed for ${repo.name}`,
      data: {
        repoId: repo.id,
        deploymentEventId: deploymentEvent.id,
        checksPassed: passedChecks,
        status: 'healthy'
      }
    };
  }

  // Failure detected - analyze with Kimi
  const failedCheckDetails = checkRuns
    .filter(c => c.conclusion === 'failure')
    .map(c => `${c.name}: ${c.output?.title || 'No details'}\n${c.output?.summary || ''}`)
    .join('\n\n');

  context.log(`Analyzing ${failedChecks} failed checks with Kimi 2.5...`);

  const kimiAnalysis = await integrations.kimi.analyzeDeploymentFailure({
    repoName: repo.name,
    commitSha: latestCommit.sha,
    failedChecks: failedCheckDetails,
    recentLogs: [] // Would be populated from deployment logs if available
  });

  // Queue auto-fix task if Kimi identifies fixable issues
  if (kimiAnalysis.isFixable && kimiAnalysis.suggestedFix) {
    context.log(`Queueing auto-fix task: ${kimiAnalysis.suggestedFix}`);
    
    await schema.taskQueue.insert({
      repo_id: repo.id,
      agent_type: 'coder',
      task_type: 'deploy_fix',
      priority: 'high',
      metadata: JSON.stringify({
        deploymentEventId: deploymentEvent.id,
        failureReason: kimiAnalysis.failureReason,
        suggestedFix: kimiAnalysis.suggestedFix,
        affectedFiles: kimiAnalysis.affectedFiles,
        analysisTimestamp: new Date().toISOString()
      }),
      created_at: new Date(),
      status: 'pending'
    });

    return {
      success: false,
      summary: `Deployment failed with ${failedChecks} check failures. Auto-fix task queued for CODER agent.`,
      data: {
        repoId: repo.id,
        deploymentEventId: deploymentEvent.id,
        failureReason: kimiAnalysis.failureReason,
        fixQueued: true,
        checksFailed: failedChecks,
        checksPassed: passedChecks
      }
    };
  }

  // Unresolvable failure - report and alert
  return {
    success: false,
    summary: `Deployment failed with ${failedChecks} unresolvable check failures. Manual intervention required.`,
    data: {
      repoId: repo.id,
      deploymentEventId: deploymentEvent.id,
      failureReason: kimiAnalysis.failureReason,
      fixQueued: false,
      requiresManualIntervention: true,
      checksFailed: failedChecks,
      checksPassed: passedChecks
    }
  };
};

export { watchdogAgent };
