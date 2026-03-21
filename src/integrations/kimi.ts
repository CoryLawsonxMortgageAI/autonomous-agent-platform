import axios from 'axios';
import { config } from '../config';
import { logger } from '../logger';

interface KimiRequest {
  systemPrompt: string;
  userMessage: string;
  maxTokens?: number;
}

interface KimiResponse {
  content: string;
  stopReason: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
  };
}

class KimiIntegration {
  private apiKey: string;
  private baseUrl: string = 'https://api.moonshot.cn/v1';
  private model: string = 'moonshot-v1-32k';

  constructor() {
    const apiKey = config.get('KIMI_API_KEY');
    if (!apiKey) {
      throw new Error('KIMI_API_KEY environment variable is required');
    }
    this.apiKey = apiKey;
  }

  async call(request: KimiRequest): Promise<KimiResponse> {
    try {
      logger.info(`Calling Kimi for analysis with model ${this.model}`);

      const response = await axios.post(
        `${this.baseUrl}/chat/completions`,
        {
          model: this.model,
          max_tokens: request.maxTokens || 4096,
          messages: [
            {
              role: 'system',
              content: request.systemPrompt
            },
            {
              role: 'user',
              content: request.userMessage
            }
          ],
          temperature: 0.7
        },
        {
          headers: {
            'Authorization': `Bearer ${this.apiKey}`,
            'Content-Type': 'application/json'
          }
        }
      );

      const result: KimiResponse = {
        content: response.data.choices[0].message.content,
        stopReason: response.data.choices[0].finish_reason,
        usage: {
          inputTokens: response.data.usage.prompt_tokens,
          outputTokens: response.data.usage.completion_tokens
        }
      };

      logger.info(
        `Kimi call completed: ${result.usage.inputTokens} input tokens, ${result.usage.outputTokens} output tokens`
      );

      return result;
    } catch (error) {
      logger.error('Kimi API call failed', error);
      throw error;
    }
  }

  async analyzeDeploymentFailure(
    errorLogs: string,
    deploymentContext: string
  ): Promise<string> {
    const systemPrompt = `You are an expert deployment troubleshooter. Analyze deployment failures and provide root cause analysis.
Suggest specific fixes and workarounds.`;

    const userMessage = `Deployment Context: ${deploymentContext}\n\nError Logs:\n${errorLogs}`;

    const response = await this.call({
      systemPrompt,
      userMessage,
      maxTokens: 2048
    });

    return response.content;
  }

  async suggestCodeFixes(
    issueDescription: string,
    relevantCode: string
  ): Promise<string> {
    const systemPrompt = `You are an expert software engineer. Analyze issues and suggest specific code fixes.
Provide corrected code with explanations.`;

    const userMessage = `Issue: ${issueDescription}\n\nRelevant Code:\n\`\`\`\n${relevantCode}\n\`\`\``;

    const response = await this.call({
      systemPrompt,
      userMessage,
      maxTokens: 3000
    });

    return response.content;
  }

  async generateTestCases(
    functionSignature: string,
    functionDescription: string
  ): Promise<Array<Record<string, unknown>>> {
    const systemPrompt = `You are a QA expert. Generate comprehensive test cases for given functions.
Respond with JSON array of test cases with: name, input, expectedOutput, description.`;

    const userMessage = `Function: ${functionSignature}\nDescription: ${functionDescription}`;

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
      logger.error('Failed to parse test cases response', error);
    }

    return [];
  }

  async optimizeQuery(sqlQuery: string, schema: string): Promise<string> {
    const systemPrompt = `You are a database performance expert. Optimize SQL queries for better performance.
Provide the optimized query with explanation.`;

    const userMessage = `Database Schema:\n${schema}\n\nCurrent Query:\n\`\`\`sql\n${sqlQuery}\n\`\`\``;

    const response = await this.call({
      systemPrompt,
      userMessage,
      maxTokens: 1024
    });

    return response.content;
  }

  async analyzeCompliance(
    documentContent: string,
    complianceStandard: string
  ): Promise<Record<string, unknown>> {
    const systemPrompt = `You are a compliance expert. Analyze documents against compliance standards.
Respond with JSON containing: compliant (boolean), issues (array), recommendations (array).`;

    const userMessage = `Standard: ${complianceStandard}\n\nDocument:\n${documentContent}`;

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
      logger.error('Failed to parse compliance analysis response', error);
    }

    return {
      compliant: false,
      issues: [],
      recommendations: []
    };
  }

  getModel(): string {
    return this.model;
  }
}

export const kimiIntegration = new KimiIntegration();