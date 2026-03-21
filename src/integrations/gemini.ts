import { GoogleGenerativeAI } from '@google/generative-ai';
import { config } from '../config';
import { logger } from '../logger';

interface GeminiRequest {
  systemPrompt: string;
  userMessage: string;
  maxTokens?: number;
}

interface GeminiResponse {
  content: string;
  stopReason: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
  };
}

class GeminiIntegration {
  private client: GoogleGenerativeAI;
  private model: string = 'gemini-2.0-flash-exp';

  constructor() {
    const apiKey = config.get('GEMINI_API_KEY');
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is required');
    }
    this.client = new GoogleGenerativeAI(apiKey);
  }

  async call(request: GeminiRequest): Promise<GeminiResponse> {
    try {
      logger.info(`Calling Gemini for analysis with model ${this.model}`);

      const model = this.client.getGenerativeModel({
        model: this.model,
        systemInstruction: request.systemPrompt
      });

      const response = await model.generateContent({
        contents: [
          {
            role: 'user',
            parts: [{ text: request.userMessage }]
          }
        ],
        generationConfig: {
          maxOutputTokens: request.maxTokens || 4096,
          temperature: 0.7
        }
      });

      const result = response.response;
      const content = result.text();

      const usageMetadata = result.usageMetadata || { promptTokenCount: 0, candidatesTokenCount: 0 };

      const geminiResponse: GeminiResponse = {
        content,
        stopReason: result.candidates?.[0]?.finishReason || 'STOP',
        usage: {
          inputTokens: usageMetadata.promptTokenCount || 0,
          outputTokens: usageMetadata.candidatesTokenCount || 0
        }
      };

      logger.info(
        `Gemini call completed: ${geminiResponse.usage.inputTokens} input tokens, ${geminiResponse.usage.outputTokens} output tokens`
      );

      return geminiResponse;
    } catch (error) {
      logger.error('Gemini API call failed', error);
      throw error;
    }
  }

  async performanceOptimization(
    codeSection: string,
    metrics: string
  ): Promise<string> {
    const systemPrompt = `You are a performance optimization expert. Analyze code for performance improvements.
Provide specific optimization recommendations with expected impact.`;

    const userMessage = `Metrics: ${metrics}\n\nCode Section:\n\`\`\`\n${codeSection}\n\`\`\``;

    const response = await this.call({
      systemPrompt,
      userMessage,
      maxTokens: 2048
    });

    return response.content;
  }

  async generateDocumentation(
    codeFile: string,
    language: string
  ): Promise<string> {
    const systemPrompt = `You are a technical documentation expert. Generate clear, comprehensive documentation.
Follow ${language} conventions and best practices.`;

    const userMessage = `Generate documentation for this code:\n\`\`\`\n${codeFile}\n\`\`\``;

    const response = await this.call({
      systemPrompt,
      userMessage,
      maxTokens: 3000
    });

    return response.content;
  }

  async detectAnomalies(
    dataPoints: string,
    threshold: number
  ): Promise<Array<Record<string, unknown>>> {
    const systemPrompt = `You are a data analyst. Detect anomalies in provided data.
Respond with JSON array of anomalies with: timestamp, value, severity, reason.`;

    const userMessage = `Anomaly Detection Threshold: ${threshold}\n\nData:\n${dataPoints}`;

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
      logger.error('Failed to parse anomaly detection response', error);
    }

    return [];
  }

  async summarizeContent(content: string): Promise<string> {
    const systemPrompt = `You are a content summarization expert. Provide concise, informative summaries.
Capture key points and main ideas.`;

    const userMessage = `Summarize this content:\n${content}`;

    const response = await this.call({
      systemPrompt,
      userMessage,
      maxTokens: 1024
    });

    return response.content;
  }

  async translateContent(
    content: string,
    targetLanguage: string
  ): Promise<string> {
    const systemPrompt = `You are a professional translator. Translate content to ${targetLanguage}.
Maintain technical accuracy and clarity.`;

    const userMessage = `Translate to ${targetLanguage}:\n${content}`;

    const response = await this.call({
      systemPrompt,
      userMessage,
      maxTokens: 2048
    });

    return response.content;
  }

  async categorizeContent(
    content: string,
    categories: string[]
  ): Promise<Record<string, unknown>> {
    const systemPrompt = `You are a content categorization expert. Classify content into provided categories.
Respond with JSON containing: category, confidence, reasoning.`;

    const categoryList = categories.join(', ');
    const userMessage = `Categories: ${categoryList}\n\nContent:\n${content}`;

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
      logger.error('Failed to parse categorization response', error);
    }

    return {
      category: 'unknown',
      confidence: 0,
      reasoning: ''
    };
  }

  getModel(): string {
    return this.model;
  }
}

export const geminiIntegration = new GeminiIntegration();