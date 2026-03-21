import type { AIMessage, AIResponse, ModelProvider } from '../types/index';
import { ClaudeIntegration } from './claude';
import { KimiIntegration } from './kimi';
import { GeminiIntegration } from './gemini';
import { logger } from '../utils/logger';
import { RetryUtil, CircuitBreaker } from '../utils/retry';

// ============================================================================
// Model Router Configuration
// ============================================================================

interface ModelRoutingConfig {
  defaultModel: ModelProvider;
  fallbackModel: ModelProvider;
  routingStrategy: 'round-robin' | 'cost-optimized' | 'latency-optimized' | 'quality-first';
  requestTimeout: number;
  circuitBreakerThreshold: number;
}

interface ModelMetrics {
  provider: ModelProvider;
  successCount: number;
  failureCount: number;
  averageLatency: number;
  averageCost: number;
  failureRate: number;
}

// ============================================================================
// Model Router
// ============================================================================

export class ModelRouter {
  private static instance: ModelRouter;
  private config: ModelRoutingConfig;
  private integrations: Map<ModelProvider, any>;
  private circuitBreakers: Map<ModelProvider, CircuitBreaker>;
  private metrics: Map<ModelProvider, ModelMetrics>;
  private requestQueue: Array<{
    provider: ModelProvider;
    messages: AIMessage[];
    timestamp: number;
  }>;

  private constructor(config: Partial<ModelRoutingConfig> = {}) {
    this.config = {
      defaultModel: config.defaultModel || 'claude',
      fallbackModel: config.fallbackModel || 'gemini',
      routingStrategy: config.routingStrategy || 'quality-first',
      requestTimeout: config.requestTimeout || 30000,
      circuitBreakerThreshold: config.circuitBreakerThreshold || 5,
    };

    this.integrations = new Map();
    this.circuitBreakers = new Map();
    this.metrics = new Map();
    this.requestQueue = [];

    this.initializeIntegrations();
    this.initializeMetrics();
  }

  static getInstance(): ModelRouter {
    if (!ModelRouter.instance) {
      ModelRouter.instance = new ModelRouter();
    }
    return ModelRouter.instance;
  }

  private initializeIntegrations(): void {
    this.integrations.set('claude', new ClaudeIntegration());
    this.integrations.set('kimi', new KimiIntegration());
    this.integrations.set('gemini', new GeminiIntegration());

    for (const provider of ['claude', 'kimi', 'gemini'] as ModelProvider[]) {
      this.circuitBreakers.set(
        provider,
        new CircuitBreaker(this.config.circuitBreakerThreshold),
      );
    }
  }

  private initializeMetrics(): void {
    for (const provider of ['claude', 'kimi', 'gemini'] as ModelProvider[]) {
      this.metrics.set(provider, {
        provider,
        successCount: 0,
        failureCount: 0,
        averageLatency: 0,
        averageCost: 0,
        failureRate: 0,
      });
    }
  }

  async route(messages: AIMessage[], preferredModel?: ModelProvider): Promise<AIResponse> {
    const startTime = Date.now();
    const targetModel = preferredModel || this.selectModel();

    logger.info('Routing request to model', {
      model: targetModel,
      messageCount: messages.length,
      strategy: this.config.routingStrategy,
    });

    try {
      const response = await this.executeWithRouting(messages, targetModel);
      this.recordSuccess(targetModel, Date.now() - startTime);
      return response;
    } catch (error) {
      logger.warn(`Model ${targetModel} failed, attempting fallback`, {
        error: error instanceof Error ? error.message : String(error),
      });

      this.recordFailure(targetModel);

      if (targetModel !== this.config.fallbackModel) {
        return this.route(messages, this.config.fallbackModel);
      }

      throw error;
    }
  }

  private selectModel(): ModelProvider {
    switch (this.config.routingStrategy) {
      case 'round-robin':
        return this.selectRoundRobin();
      case 'cost-optimized':
        return this.selectCostOptimized();
      case 'latency-optimized':
        return this.selectLatencyOptimized();
      case 'quality-first':
      default:
        return this.selectQualityFirst();
    }
  }

  private selectRoundRobin(): ModelProvider {
    const providers: ModelProvider[] = ['claude', 'kimi', 'gemini'];
    const requestCount = this.requestQueue.length;
    return providers[requestCount % providers.length];
  }

  private selectCostOptimized(): ModelProvider {
    const metrics = Array.from(this.metrics.values()).filter(
      (m) => this.circuitBreakers.get(m.provider)?.getState() !== 'open',
    );

    if (metrics.length === 0) return this.config.defaultModel;

    metrics.sort((a, b) => a.averageCost - b.averageCost);
    return metrics[0].provider;
  }

  private selectLatencyOptimized(): ModelProvider {
    const metrics = Array.from(this.metrics.values()).filter(
      (m) => this.circuitBreakers.get(m.provider)?.getState() !== 'open',
    );

    if (metrics.length === 0) return this.config.defaultModel;

    metrics.sort((a, b) => a.averageLatency - b.averageLatency);
    return metrics[0].provider;
  }

  private selectQualityFirst(): ModelProvider {
    const metrics = Array.from(this.metrics.values()).filter(
      (m) => this.circuitBreakers.get(m.provider)?.getState() !== 'open',
    );

    if (metrics.length === 0) return this.config.defaultModel;

    metrics.sort((a, b) => {
      const scoreA = (a.successCount / (a.successCount + a.failureCount || 1)) * (1 - a.failureRate);
      const scoreB = (b.successCount / (b.successCount + b.failureCount || 1)) * (1 - b.failureRate);
      return scoreB - scoreA;
    });

    return metrics[0].provider;
  }

  private async executeWithRouting(messages: AIMessage[], provider: ModelProvider): Promise<AIResponse> {
    const integration = this.integrations.get(provider);
    if (!integration) {
      throw new Error(`Unknown model provider: ${provider}`);
    }

    const circuitBreaker = this.circuitBreakers.get(provider);
    if (!circuitBreaker) {
      throw new Error(`No circuit breaker for provider: ${provider}`);
    }

    return circuitBreaker.execute(async () => {
      return RetryUtil.executeWithRetry(
        () => integration.complete(messages),
        { maxAttempts: 2, initialDelayMs: 100, maxDelayMs: 1000 },
      );
    });
  }

  private recordSuccess(provider: ModelProvider, latencyMs: number): void {
    const metrics = this.metrics.get(provider);
    if (!metrics) return;

    metrics.successCount++;
    metrics.averageLatency = (metrics.averageLatency * (metrics.successCount - 1) + latencyMs) / metrics.successCount;
    metrics.failureRate = metrics.failureCount / (metrics.successCount + metrics.failureCount);

    logger.debug('Model request succeeded', {
      provider,
      latencyMs,
      successCount: metrics.successCount,
    });
  }

  private recordFailure(provider: ModelProvider): void {
    const metrics = this.metrics.get(provider);
    if (!metrics) return;

    metrics.failureCount++;
    metrics.failureRate = metrics.failureCount / (metrics.successCount + metrics.failureCount);

    logger.warn('Model request failed', {
      provider,
      failureCount: metrics.failureCount,
      failureRate: metrics.failureRate,
    });
  }

  getMetrics(): Map<ModelProvider, ModelMetrics> {
    return this.metrics;
  }

  getCircuitBreakerState(): Record<ModelProvider, string> {
    return {
      claude: this.circuitBreakers.get('claude')?.getState() || 'unknown',
      kimi: this.circuitBreakers.get('kimi')?.getState() || 'unknown',
      gemini: this.circuitBreakers.get('gemini')?.getState() || 'unknown',
    } as Record<ModelProvider, string>;
  }

  resetCircuitBreaker(provider: ModelProvider): void {
    const circuitBreaker = this.circuitBreakers.get(provider);
    if (circuitBreaker) {
      circuitBreaker.reset();
      logger.info(`Circuit breaker reset for ${provider}`);
    }
  }

  updateConfig(config: Partial<ModelRoutingConfig>): void {
    this.config = { ...this.config, ...config };
    logger.info('Model router config updated', { config: this.config });
  }

  clearMetrics(): void {
    for (const metrics of this.metrics.values()) {
      metrics.successCount = 0;
      metrics.failureCount = 0;
      metrics.averageLatency = 0;
      metrics.averageCost = 0;
      metrics.failureRate = 0;
    }
    logger.info('Model metrics cleared');
  }
}

export const modelRouter = ModelRouter.getInstance();
