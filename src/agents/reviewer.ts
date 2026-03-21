import { AgentModule, AgentContext, AgentResult, AGENT_AI_ROUTING, SYSTEM_IDENTITY } from './types';
import * as schema from '../db/schema';
import * as config from '../config';
import * as integrations from '../integrations';
import { getPRDetails, requestReview, approvePR, requestChanges } from '../integrations/github';

const reviewerAgent: AgentModule = {
  type: 'reviewer',
  name: 'REVIEWER',
  description: 'Reviews code quality, security, and architecture decisions on pull requests. Uses Claude for comprehensive analysis.',

  canHandle(taskType: string): boolean {
    return taskType === 'review';
  },

  async execute(context: AgentContext, taskMetadata: Record<string, any>): Promise<AgentResult> {
    const { repoId, prNumber } = taskMetadata;

    if (!repoId || !prNumber) {
      return {
        success: false,
        summary: 'Missing required metadata: repoId and prNumber'
      };
    }

    // Find the repository
    const repos = await schema.repositories.select().where(eq(schema.repositories.id, repoId));
    if (repos.length === 0) {
      return { success: false, summary: `Repository ${repoId} not found` };
    }
    const repo = repos[0];

    context.log(`Starting code review for ${repo.name}#${prNumber}`);

    // Get PR details
    const prDetails = await getPRDetails(repo.github_owner, repo.github_repo, prNumber);
    context.log(`PR: ${prDetails.title}`);

    // Get changed files and their diffs
    const changedFiles = prDetails.files;
    const fileDiffs = await Promise.all(
      changedFiles.map(async (file) => ({
        path: file.filename,
        status: file.status,
        additions: file.additions,
        deletions: file.deletions,
        patch: file.patch,
        language: getFileLanguage(file.filename)
      }))
    );

    // Filter for code files (TypeScript, JavaScript, etc.)
    const codeFiles = fileDiffs.filter(f => ['typescript', 'javascript', 'sql'].includes(f.language));

    context.log(`Reviewing ${codeFiles.length} code files`);

    // Build review context
    const reviewContext = `
# Code Review Request
**Repository:** ${repo.name}
**PR:** #${prNumber} - ${prDetails.title}
**Author:** ${prDetails.user.login}

## Description
${prDetails.body || 'No description provided'}

## Files Changed
${codeFiles.map(f => `- ${f.path}: ${f.additions} additions, ${f.deletions} deletions`).join('\n')}

## Changes to Review
${codeFiles.map(f => `
### ${f.path}
\`\`\`diff
${f.patch}
\`\`\`
`).join('\n')}

## Review Criteria
1. TypeScript strict mode compliance
2. Security vulnerabilities (SQL injection, XSS, auth issues)
3. Mortgage domain rules and compliance
4. Database schema and Drizzle ORM usage
5. Error handling and logging
6. Performance implications
7. Test coverage
8. UI theme consistency
`;

    // Request review from Claude
    const reviewPrompt = `${SYSTEM_IDENTITY}

You are performing a comprehensive code review. Analyze the changes and provide:
1. Summary of changes
2. Security vulnerabilities (if any)
3. Performance issues (if any)
4. Best practice violations
5. Missing tests or documentation
6. Approval recommendation with conditional comments if needed

Format your response as:
===REVIEW_SUMMARY===
[summary]

===SECURITY_ISSUES===
[list or "None"]

===PERFORMANCE_ISSUES===
[list or "None"]

===BEST_PRACTICES===
[list or "None"]

===RECOMMENDATION===
APPROVE|REQUEST_CHANGES|COMMENT

===CONDITIONAL_COMMENTS===
[comment details if REQUEST_CHANGES or COMMENT]

${reviewContext}`;

    const reviewAnalysis = await integrations.claude.generateReview(reviewPrompt);

    // Parse review analysis
    const { recommendation, securityIssues, performanceIssues, bestPractices, conditionalComments } = parseReviewAnalysis(reviewAnalysis);

    // Record review in database
    const reviewRecord = await schema.reviews.insert({
      repo_id: repo.id,
      pr_number: prNumber,
      reviewer_agent: 'reviewer',
      security_issues: JSON.stringify(securityIssues),
      performance_issues: JSON.stringify(performanceIssues),
      best_practice_violations: JSON.stringify(bestPractices),
      recommendation: recommendation,
      analysis_detail: reviewAnalysis,
      created_at: new Date()
    });

    context.log(`Review recorded with recommendation: ${recommendation}`);

    // Post review to GitHub
    if (recommendation === 'APPROVE') {
      await approvePR(repo.github_owner, repo.github_repo, prNumber, 'Code review passed all quality checks.');
      return {
        success: true,
        summary: `PR #${prNumber} approved. All quality checks passed.`,
        data: {
          repoId: repo.id,
          prNumber: prNumber,
          reviewId: reviewRecord.id,
          recommendation: 'APPROVE',
          securityIssuesFound: securityIssues.length > 0,
          performanceIssuesFound: performanceIssues.length > 0
        }
      };
    } else if (recommendation === 'REQUEST_CHANGES') {
      const reviewBody = buildReviewComment(securityIssues, performanceIssues, bestPractices, conditionalComments);
      await requestChanges(repo.github_owner, repo.github_repo, prNumber, reviewBody);
      
      return {
        success: false,
        summary: `PR #${prNumber} requires changes. ${securityIssues.length} security issues, ${performanceIssues.length} performance issues found.`,
        data: {
          repoId: repo.id,
          prNumber: prNumber,
          reviewId: reviewRecord.id,
          recommendation: 'REQUEST_CHANGES',
          securityIssuesCount: securityIssues.length,
          performanceIssuesCount: performanceIssues.length
        }
      };
    } else {
      // COMMENT - post constructive feedback without blocking
      const reviewBody = buildReviewComment(securityIssues, performanceIssues, bestPractices, conditionalComments);
      await requestReview(repo.github_owner, repo.github_repo, prNumber, reviewBody);
      
      return {
        success: true,
        summary: `PR #${prNumber} has constructive feedback posted.`,
        data: {
          repoId: repo.id,
          prNumber: prNumber,
          reviewId: reviewRecord.id,
          recommendation: 'COMMENT'
        }
      };
    }
  }
};

// Helper: Get file language from extension
function getFileLanguage(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  const langMap: Record<string, string> = {
    'ts': 'typescript',
    'tsx': 'typescript',
    'js': 'javascript',
    'jsx': 'javascript',
    'sql': 'sql',
    'json': 'json',
    'html': 'html',
    'css': 'css'
  };
  return langMap[ext] || 'unknown';
}

// Helper: Parse Claude review analysis
function parseReviewAnalysis(analysis: string): {
  recommendation: string;
  securityIssues: string[];
  performanceIssues: string[];
  bestPractices: string[];
  conditionalComments: string;
} {
  const sections = {
    recommendation: extractSection(analysis, 'RECOMMENDATION'),
    securityIssues: extractListSection(analysis, 'SECURITY_ISSUES'),
    performanceIssues: extractListSection(analysis, 'PERFORMANCE_ISSUES'),
    bestPractices: extractListSection(analysis, 'BEST_PRACTICES'),
    conditionalComments: extractSection(analysis, 'CONDITIONAL_COMMENTS')
  };

  return {
    recommendation: sections.recommendation.includes('REQUEST_CHANGES') ? 'REQUEST_CHANGES' : 
                   sections.recommendation.includes('APPROVE') ? 'APPROVE' : 'COMMENT',
    securityIssues: sections.securityIssues,
    performanceIssues: sections.performanceIssues,
    bestPractices: sections.bestPractices,
    conditionalComments: sections.conditionalComments
  };
}

// Helper: Extract section from analysis
function extractSection(text: string, sectionName: string): string {
  const regex = new RegExp(`===\\s*${sectionName}\\s*===\\n([\\s\\S]*?)(?===|$)`, 'i');
  const match = text.match(regex);
  return match ? match[1].trim() : '';
}

// Helper: Extract list items from section
function extractListSection(text: string, sectionName: string): string[] {
  const section = extractSection(text, sectionName);
  if (section.toLowerCase() === 'none') return [];
  return section.split('\n').filter(line => line.trim().match(/^[-*•]/)).map(line => line.trim());
}

// Helper: Build review comment for GitHub
function buildReviewComment(
  securityIssues: string[],
  performanceIssues: string[],
  bestPractices: string[],
  conditionalComments: string
): string {
  let comment = '## Code Review Results\n\n';

  if (securityIssues.length > 0) {
    comment += '### ⚠️ Security Issues\n' + securityIssues.join('\n') + '\n\n';
  }

  if (performanceIssues.length > 0) {
    comment += '### 🐌 Performance Issues\n' + performanceIssues.join('\n') + '\n\n';
  }

  if (bestPractices.length > 0) {
    comment += '### 💡 Best Practice Improvements\n' + bestPractices.join('\n') + '\n\n';
  }

  if (conditionalComments) {
    comment += '### 📝 Detailed Feedback\n' + conditionalComments + '\n\n';
  }

  comment += '_Review completed by REVIEWER agent_';
  return comment;
}

export { reviewerAgent };
