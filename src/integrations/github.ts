import { Octokit } from '@octokit/rest';
import { createAppAuth } from '@octokit/auth-app';
import logger from '../utils/logger';
import config from '../config';

export interface GitHubIssue {
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed';
  labels: string[];
  assignees: string[];
  url: string;
}

export interface GitHubPullRequest {
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed' | 'merged';
  head: {
    ref: string;
    sha: string;
  };
  base: {
    ref: string;
  };
  url: string;
  review_comments_url: string;
}

export interface GitHubCommit {
  sha: string;
  message: string;
  author: string;
  timestamp: string;
  url: string;
}

export interface PullRequestReviewComment {
  id: number;
  body: string;
  path: string;
  line: number;
  author: string;
  created_at: string;
}

class GitHubIntegration {
  private octokit: Octokit;
  private owner: string;
  private repo: string;

  constructor() {
    const token = config.github.token;
    const appId = config.github.appId;
    const privateKey = config.github.privateKey;

    if (appId && privateKey) {
      const auth = createAppAuth({
        appId,
        privateKey,
        clientId: config.github.clientId,
        clientSecret: config.github.clientSecret,
      });
      this.octokit = new Octokit({ authStrategy: createAppAuth, auth });
    } else if (token) {
      this.octokit = new Octokit({ auth: token });
    } else {
      throw new Error('GitHub token or app credentials are required');
    }

    this.owner = config.github.owner;
    this.repo = config.github.repo;
  }

  async listIssues(state: 'open' | 'closed' | 'all' = 'open'): Promise<GitHubIssue[]> {
    try {
      const response = await this.octokit.issues.listForRepo({
        owner: this.owner,
        repo: this.repo,
        state,
        per_page: 100,
      });

      return response.data.map((issue) => ({
        number: issue.number,
        title: issue.title,
        body: issue.body || '',
        state: issue.state as 'open' | 'closed',
        labels: issue.labels.map((label) => (typeof label === 'string' ? label : label.name)),
        assignees: issue.assignees?.map((assignee) => assignee.login) || [],
        url: issue.html_url,
      }));
    } catch (error) {
      logger.error(`Error listing GitHub issues: ${error}`);
      throw error;
    }
  }

  async createIssue(title: string, body: string, labels: string[] = []): Promise<GitHubIssue> {
    try {
      const response = await this.octokit.issues.create({
        owner: this.owner,
        repo: this.repo,
        title,
        body,
        labels,
      });

      return {
        number: response.data.number,
        title: response.data.title,
        body: response.data.body || '',
        state: response.data.state as 'open' | 'closed',
        labels: response.data.labels.map((label) => (typeof label === 'string' ? label : label.name)),
        assignees: response.data.assignees?.map((assignee) => assignee.login) || [],
        url: response.data.html_url,
      };
    } catch (error) {
      logger.error(`Error creating GitHub issue: ${error}`);
      throw error;
    }
  }

  async listPullRequests(state: 'open' | 'closed' | 'all' = 'open'): Promise<GitHubPullRequest[]> {
    try {
      const response = await this.octokit.pulls.list({
        owner: this.owner,
        repo: this.repo,
        state,
        per_page: 100,
      });

      return response.data.map((pr) => ({
        number: pr.number,
        title: pr.title,
        body: pr.body || '',
        state: pr.state as 'open' | 'closed' | 'merged',
        head: {
          ref: pr.head.ref,
          sha: pr.head.sha,
        },
        base: {
          ref: pr.base.ref,
        },
        url: pr.html_url,
        review_comments_url: pr.review_comments_url,
      }));
    } catch (error) {
      logger.error(`Error listing GitHub pull requests: ${error}`);
      throw error;
    }
  }

  async createPullRequest(
    title: string,
    body: string,
    headBranch: string,
    baseBranch: string = 'main'
  ): Promise<GitHubPullRequest> {
    try {
      const response = await this.octokit.pulls.create({
        owner: this.owner,
        repo: this.repo,
        title,
        body,
        head: headBranch,
        base: baseBranch,
      });

      return {
        number: response.data.number,
        title: response.data.title,
        body: response.data.body || '',
        state: response.data.state as 'open' | 'closed' | 'merged',
        head: {
          ref: response.data.head.ref,
          sha: response.data.head.sha,
        },
        base: {
          ref: response.data.base.ref,
        },
        url: response.data.html_url,
        review_comments_url: response.data.review_comments_url,
      };
    } catch (error) {
      logger.error(`Error creating GitHub pull request: ${error}`);
      throw error;
    }
  }

  async mergePullRequest(prNumber: number, mergeMethod: 'merge' | 'squash' | 'rebase' = 'merge'): Promise<boolean> {
    try {
      await this.octokit.pulls.merge({
        owner: this.owner,
        repo: this.repo,
        pull_number: prNumber,
        merge_method: mergeMethod,
      });
      return true;
    } catch (error) {
      logger.error(`Error merging GitHub pull request: ${error}`);
      return false;
    }
  }

  async getPullRequestReviews(prNumber: number): Promise<PullRequestReviewComment[]> {
    try {
      const response = await this.octokit.pulls.listReviewComments({
        owner: this.owner,
        repo: this.repo,
        pull_number: prNumber,
        per_page: 100,
      });

      return response.data.map((comment) => ({
        id: comment.id,
        body: comment.body,
        path: comment.path,
        line: comment.line,
        author: comment.user?.login || 'unknown',
        created_at: comment.created_at,
      }));
    } catch (error) {
      logger.error(`Error getting PR reviews: ${error}`);
      throw error;
    }
  }

  async listCommits(ref: string = 'main', perPage: number = 30): Promise<GitHubCommit[]> {
    try {
      const response = await this.octokit.repos.listCommits({
        owner: this.owner,
        repo: this.repo,
        sha: ref,
        per_page: perPage,
      });

      return response.data.map((commit) => ({
        sha: commit.sha,
        message: commit.commit.message,
        author: commit.commit.author?.name || 'unknown',
        timestamp: commit.commit.author?.date || '',
        url: commit.html_url,
      }));
    } catch (error) {
      logger.error(`Error listing GitHub commits: ${error}`);
      throw error;
    }
  }

  async getRepositoryStats(): Promise<{
    stars: number;
    forks: number;
    watchers: number;
    openIssues: number;
    language: string;
  }> {
    try {
      const response = await this.octokit.repos.get({
        owner: this.owner,
        repo: this.repo,
      });

      return {
        stars: response.data.stargazers_count,
        forks: response.data.forks_count,
        watchers: response.data.watchers_count,
        openIssues: response.data.open_issues_count,
        language: response.data.language || 'unknown',
      };
    } catch (error) {
      logger.error(`Error getting repository stats: ${error}`);
      throw error;
    }
  }

  async createWebhook(
    url: string,
    events: string[] = ['push', 'pull_request', 'issues'],
    active: boolean = true
  ): Promise<{ id: number; url: string }> {
    try {
      const response = await this.octokit.repos.createWebhook({
        owner: this.owner,
        repo: this.repo,
        config: {
          url,
          content_type: 'json',
        },
        events,
        active,
      });

      return {
        id: response.data.id,
        url: response.data.config.url,
      };
    } catch (error) {
      logger.error(`Error creating GitHub webhook: ${error}`);
      throw error;
    }
  }

  async getFileContent(path: string, ref: string = 'main'): Promise<string> {
    try {
      const response = await this.octokit.repos.getContent({
        owner: this.owner,
        repo: this.repo,
        path,
        ref,
      });

      if (Array.isArray(response.data)) {
        throw new Error('Path is a directory, not a file');
      }

      if ('content' in response.data) {
        return Buffer.from(response.data.content, 'base64').toString('utf-8');
      }

      throw new Error('Unable to retrieve file content');
    } catch (error) {
      logger.error(`Error getting file content: ${error}`);
      throw error;
    }
  }

  async updateFileContent(path: string, content: string, message: string, branch: string = 'main'): Promise<{ sha: string; url: string }> {
    try {
      let fileSha: string | undefined;

      try {
        const existingFile = await this.octokit.repos.getContent({
          owner: this.owner,
          repo: this.repo,
          path,
          ref: branch,
        });

        if (!Array.isArray(existingFile.data) && 'sha' in existingFile.data) {
          fileSha = existingFile.data.sha;
        }
      } catch (e) {
        // File doesn't exist, will create new file
      }

      const response = await this.octokit.repos.createOrUpdateFileContents({
        owner: this.owner,
        repo: this.repo,
        path,
        message,
        content: Buffer.from(content).toString('base64'),
        branch,
        sha: fileSha,
      });

      return {
        sha: response.data.commit.sha,
        url: response.data.commit.html_url,
      };
    } catch (error) {
      logger.error(`Error updating file content: ${error}`);
      throw error;
    }
  }
}

export default new GitHubIntegration();
