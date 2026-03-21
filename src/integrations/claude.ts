import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config';
import { logger } from '../logger';

interface ClaudeRequest {
  systemPrompt: string;
  userMessage: string;
  maxTokens?: number;
}

interface ClaudeResponse {
  content: string;
  stopReason: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
  };
}

class ClaudeIntegration {
  private client: Anthropic;
  private model: string = 'claude-3-5-sonnet-20241022';

  constructor() {
    const apiKey = config.get('CLAUDE_API_KEY');
    if (!apiKey) {
      throw new Error('CLAUDE_API_KEY environment variable is required');
    }
    this.client = new Anthropic({ apiKey });
  }

  async call(request: ClaudeRequest): Promise<ClaudeResponse> {
    try {
      logger.info(`Calling Claude for analysis with model ${this.model}`);
      
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: request.maxTokens || 4096,
        system: request.systemPrompt,
        messages: [
          {
            role: 'user',
            content: request.userMessage
          }
        ]
      });

      const contentBlock = response.content[0];
      if (contentBlock.type !== 'text') {
        throw new Error('Unexpected response type from Claude');
      }

      const result: ClaudeResponse = {
        content: contentBlock.text,
        stopReason: response.stop_reason,
        usage: {
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens
        }
      };

      logger.info(
        `Claude call completed: ${result.usage.inputTokens} input tokens, ${result.usage.outputTokens} output tokens`
      );

      return result;
    } catch (error) {
      logger.error('Claude API call failed', error);
      throw error;
    }
  }

  async analyzeCode(code: string, context: string): Promise<string> {
    const systemPrompt = `You are an expert code reviewer. Analyze the provided code and context.
Provide insights on code quality, potential bugs, performance issues, and security concerns.
Format your response with clear sections for each type of issue.`;

    const userMessage = `Context: ${context}\n\nCode to review:\n\`\`\`\n${code}\n\`\`\``;

    const response = await this.call({
      systemPrompt,
      userMessage,
      maxTokens: 2048
    });

    return response.content;
  }

  async generateCode(requirement: string, existingCode?: string): Promise<string> {
    const systemPrompt = `You are an expert TypeScript developer. Generate code that meets the requirements.
Use modern TypeScript practices, proper error handling, and follow the existing code style.
If existing code is provided, maintain consistency with it.`;

    let userMessage = `Requirement: ${requirement}`;
    if (existingCode) {
      userMessage += `\n\nExisting code for reference:\n\`\`\`typescript\n${existingCode}\n\`\`\``;
    }

    const response = await this.call({
      systemPrompt,
      userMessage,
      maxTokens: 4096
    });

    return response.content;
  }

  async classifyIssue(issueTitle: string, issueBody: string): Promise<Record<string, unknown>> {
    const systemPrompt = `You are a GitHub issue classifier. Analyze issues and provide structured classification.
Respond with JSON containing: category (bug|feature|documentation|refactoring), severity (critical|high|medium|low), assignedAgent (coder|watchdog|reviewer|scout).`;

    const userMessage = `Issue Title: ${issueTitle}\n\nIssue Body: ${issueBody}`;

    const response = await this.call({
      systemPrompt,
      userMessage,
      maxTokens: 500
    });

    try {
      const jsonMatch = response.content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch (error) {
      logger.error('Failed to parse Claude classification response', error);
    }

    return {
      category: 'feature',
      severity: 'medium',
      assignedAgent: 'scout'
    };
  }

  async scanSecurityVulnerabilities(code: string, filePath: string): Promise<Array<Record<string, unknown>>> {
    const systemPrompt = `You are a security expert analyzing code for vulnerabilities.
Identify potential security issues, data exposure risks, and compliance problems.
Respond with JSON array of vulnerabilities with: type, severity (critical|high|medium|low), description, location.`;

    const userMessage = `File: ${filePath}\n\nCode:\n\`\`\`\n${code}\n\`\`\``;

    const response = await this.call({
      systemPrompt,
      userMessage,
      maxTokens: 2048
    });

    try {
      const jsonMatch = response.content.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch (error) {
      logger.error('Failed to parse security scan response', error);
    }

    return [];
  }

  async generateReview(
    fileName: string,
    fileContent: string,
    changeContext: string
  ): Promise<Record<string, unknown>> {
    const systemPrompt = `You are a senior code reviewer. Review code changes and provide structured feedback.
Respond with JSON containing: recommendation (APPROVE|REQUEST_CHANGES|COMMENT), securityIssues (array), performanceIssues (array), bestPractices (array).`;

    const userMessage = `File: ${fileName}\nChange Context: ${changeContext}\n\nCode:\n\`\`\`\n${fileContent}\n\`\`\``;

    const response = await this.call({
      systemPrompt,
      userMessage,
      maxTokens: 2048
    });

    try {
      const jsonMatch = response.content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch (error) {
      logger.error('Failed to parse review response', error);
    }

    return {
      recommendation: 'COMMENT',
      securityIssues: [],
      performanceIssues: [],
      bestPractices: []
    };
  }

  getModel(): string {
    return this.model;
  }
}

export const claudeIntegration = new ClaudeIntegration();