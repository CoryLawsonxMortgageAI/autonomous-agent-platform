import { AgentModule, AgentContext, AgentResult, SYSTEM_IDENTITY } from './types';
import * as schema from '../db/schema';
import * as config from '../config';
import * as integrations from '../integrations';
import { listIssues, createIssueComment, labelIssue, assignIssue } from '../integrations/github';

const scoutAgent: AgentModule = {
  type: 'scout',
  name: 'SCOUT',
  description: 'Triages GitHub issues and performs security scanning. Routes issues to appropriate agents based on type and severity.',

  canHandle(taskType: string): boolean {
    return taskType === 'issue_triage' || taskType === 'security_scan';
  },

  async execute(context: AgentContext, taskMetadata: Record<string, any>): Promise<AgentResult> {
    const { repoId, taskType, issueNumber } = taskMetadata;

    if (!repoId) {
      return { success: false, summary: 'Missing required metadata: repoId' };
    }

    // Find the repository
    const repos = await schema.repositories.select().where(eq(schema.repositories.id, repoId));
    if (repos.length === 0) {
      return { success: false, summary: `Repository ${repoId} not found` };
    }
    const repo = repos[0];

    if (taskType === 'security_scan') {
      return await performSecurityScan(context, repo);
    } else {
      return await triageIssue(context, repo, issueNumber);
    }
  }
};

// Triage a specific issue
async function triageIssue(context: AgentContext, repo: any, issueNumber: number): Promise<AgentResult> {
  context.log(`Triaging issue #${issueNumber} in ${repo.name}`);

  // Fetch issue details from GitHub
  const issue = await integrations.github.getIssueDetails(repo.github_owner, repo.github_repo, issueNumber);

  if (!issue) {
    return { success: false, summary: `Issue #${issueNumber} not found` };
  }

  context.log(`Issue: ${issue.title}`);

  // Analyze issue with Claude
  const triagePrompt = `${SYSTEM_IDENTITY}

You are triaging a GitHub issue for a mortgage technology platform. Analyze and classify this issue:

**Issue:** ${issue.title}
**Description:** ${issue.body || 'No description'}
**Labels:** ${issue.labels.map((l: any) => l.name).join(', ') || 'None'}

Provide your analysis in this exact format:

===CATEGORY===
bug|feature|documentation|tech_debt|security

===SEVERITY===
critical|high|medium|low

===ASSIGNED_AGENT===
coder|watchdog|reviewer|scout

===SUMMARY===
[1-2 sentence summary]

===RECOMMENDED_LABELS===
[comma-separated list]

===REASONING===
[brief reasoning for routing decision]`;

  const triageAnalysis = await integrations.claude.analyze(triagePrompt);
  const { category, severity, assignedAgent, recommendedLabels, summary } = parseTriageAnalysis(triageAnalysis);

  context.log(`Classified as ${category} (${severity}). Routing to ${assignedAgent}.`);

  // Update issue with labels and comment
  if (recommendedLabels.length > 0) {
    await labelIssue(repo.github_owner, repo.github_repo, issueNumber, recommendedLabels);
  }

  const triageComment = `## Triage Results
**Category:** ${category}
**Severity:** ${severity}
**Recommended Agent:** ${assignedAgent}

${summary}

_Auto-triaged by SCOUT agent_`;

  await createIssueComment(repo.github_owner, repo.github_repo, issueNumber, triageComment);

  // Record triage decision
  const triageRecord = await schema.triageDecisions.insert({
    repo_id: repo.id,
    issue_number: issueNumber,
    issue_title: issue.title,
    category: category,
    severity: severity,
    assigned_agent: assignedAgent,
    analysis_detail: triageAnalysis,
    created_at: new Date()
  });

  // Queue task for assigned agent if not documentation or tech debt
  if (!['documentation', 'tech_debt'].includes(category)) {
    await schema.taskQueue.insert({
      repo_id: repo.id,
      agent_type: assignedAgent,
      task_type: category === 'bug' ? 'bugfix' : 'feature',
      priority: severity === 'critical' ? 'high' : severity === 'high' ? 'high' : 'normal',
      metadata: JSON.stringify({
        issueNumber: issueNumber,
        issueTitle: issue.title,
        triageId: triageRecord.id
      }),
      created_at: new Date(),
      status: 'pending'
    });
  }

  return {
    success: true,
    summary: `Issue #${issueNumber} triaged as ${category} (${severity}). Routed to ${assignedAgent}.`,
    data: {
      repoId: repo.id,
      issueNumber: issueNumber,
      category: category,
      severity: severity,
      assignedAgent: assignedAgent,
      triageId: triageRecord.id
    }
  };
}

// Perform security scan on repository
async function performSecurityScan(context: AgentContext, repo: any): Promise<AgentResult> {
  context.log(`Performing security scan on ${repo.name}`);

  // Get repository tree
  const repoTree = await integrations.github.getRepoTree(repo.github_owner, repo.github_repo);

  // Scan for sensitive patterns
  const scanResults = await integrations.claude.performSecurityScan({
    repoName: repo.name,
    repoStructure: repoTree,
    language: 'typescript'
  });

  const { vulnerabilities, riskLevel, recommendations } = scanResults;

  context.log(`Found ${vulnerabilities.length} potential vulnerabilities. Risk level: ${riskLevel}`);

  // Record security scan
  const scanRecord = await schema.securityScans.insert({
    repo_id: repo.id,
    risk_level: riskLevel,
    vulnerabilities_found: vulnerabilities.length,
    scan_detail: JSON.stringify({
      vulnerabilities: vulnerabilities,
      recommendations: recommendations
    }),
    scanned_at: new Date()
  });

  // If vulnerabilities found, create issues
  if (vulnerabilities.length > 0) {
    for (const vuln of vulnerabilities.slice(0, 5)) { // Limit to 5 issues per scan
      const issueTitle = `[SECURITY] ${vuln.type}: ${vuln.description}`;
      const issueBody = `## Security Vulnerability Detected

**Type:** ${vuln.type}
**Severity:** ${vuln.severity}
**Location:** ${vuln.location || 'Unknown'}

### Description
${vuln.details}

### Remediation
${vuln.remediation}

_Detected by SCOUT security scan_`;

      try {
        await integrations.github.createIssue(repo.github_owner, repo.github_repo, issueTitle, issueBody);
      } catch (err) {
        context.log(`Error creating security issue: ${err}`);
      }
    }
  }

  return {
    success: vulnerabilities.length === 0,
    summary: `Security scan complete. Found ${vulnerabilities.length} vulnerabilities. Risk level: ${riskLevel}`,
    data: {
      repoId: repo.id,
      scanId: scanRecord.id,
      vulnerabilitiesFound: vulnerabilities.length,
      riskLevel: riskLevel,
      issuesCreated: Math.min(vulnerabilities.length, 5)
    }
  };
}

// Parse triage analysis
function parseTriageAnalysis(analysis: string): {
  category: string;
  severity: string;
  assignedAgent: string;
  recommendedLabels: string[];
  summary: string;
} {
  const extractSection = (name: string): string => {
    const regex = new RegExp(`===\\s*${name}\\s*===\\n(.+?)(?=\\n===|$)`, 'is');
    const match = analysis.match(regex);
    return match ? match[1].trim() : '';
  };

  const categoryStr = extractSection('CATEGORY').toLowerCase();
  const severityStr = extractSection('SEVERITY').toLowerCase();
  const agentStr = extractSection('ASSIGNED_AGENT').toLowerCase();
  const labelsStr = extractSection('RECOMMENDED_LABELS');

  return {
    category: ['bug', 'feature', 'documentation', 'tech_debt', 'security'].find(c => categoryStr.includes(c)) || 'bug',
    severity: ['critical', 'high', 'medium', 'low'].find(s => severityStr.includes(s)) || 'medium',
    assignedAgent: ['coder', 'watchdog', 'reviewer', 'scout'].find(a => agentStr.includes(a)) || 'coder',
    recommendedLabels: labelsStr.split(',').map(l => l.trim()).filter(l => l.length > 0),
    summary: extractSection('SUMMARY')
  };
}

export { scoutAgent };
