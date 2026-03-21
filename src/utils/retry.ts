import { logger } from './logger';

// Retry configuration interface
export interface RetryConfig {
  maxAttempts: number;
  initialDelayMs: number;
  maxDelayMs: number;
  backoffMultiplier: number;
  jitterFactor: number;
}

// Default retry configuration
export const DEFAULT_RETRY_CONFIG: RetryConfig = {
  maxAttempts: 3,
  initialDelayMs: 100,
  maxDelayMs: 10000,
  backoffMultiplier: 2,
  jitterFactor: 0.1,
};

// Retry context for tracking attempts
export interface RetryContext {
  attempt: number;
  totalAttempts: number;
  lastError?: Error;
  nextRetryDelayMs?: number;
}

/**
 * Retry utility with exponential backoff and jitter
 */
export class RetryUtil {
  /**
   * Execute function with retry logic
   */
  static async executeWithRetry<T>(
    fn: () => Promise<T>,
    config: Partial<RetryConfig> = {},
    label?: string
  ): Promise<T> {
    const fullConfig = { ...DEFAULT_RETRY_CONFIG, ...config };

    for (let attempt = 1; attempt <= fullConfig.maxAttempts; attempt++) {
      try {
        return await fn();
      } catch (error) {
        const context: RetryContext = {
          attempt,
          totalAttempts: fullConfig.maxAttempts,
          lastError: error instanceof Error ? error : new Error(String(error)),
        };

        if (attempt === fullConfig.maxAttempts) {
          logger.error(
            `${label || 'Operation'} failed after ${fullConfig.maxAttempts} attempts`,
            context.lastError,
            { label, attempt, config: fullConfig }
          );
          throw context.lastError;
        }

        const delayMs = this.calculateDelay(attempt, fullConfig);
        context.nextRetryDelayMs = delayMs;

        logger.warn(
          `${label || 'Operation'} failed, retrying in ${delayMs}ms`,
          context.lastError,
          { label, attempt, delayMs }
        );

        await this.sleep(delayMs);
      }
    }

    throw new Error('Retry logic error: unreachable code');
  }

  /**
   * Execute multiple operations in parallel with retry
   */
  static async executeWithRetryParallel<T>(
    operations: Array<{ name: string; fn: () => Promise<T> }>,
    config: Partial<RetryConfig> = {}
  ): Promise<Array<{ name: string; result?: T; error?: Error }>> {
    return Promise.all(
      operations.map(async (op) => {
        try {
          const result = await this.executeWithRetry(op.fn, config, op.name);
          return { name: op.name, result };
        } catch (error) {
          return {
            name: op.name,
            error: error instanceof Error ? error : new Error(String(error)),
          };
        }
      })
    );
  }

  /**
   * Calculate delay with exponential backoff and jitter
   */
  private static calculateDelay(attempt: number, config: RetryConfig): number {
    // Exponential backoff: delay = initial * multiplier^(attempt-1)
    const exponentialDelay = config.initialDelayMs *
      Math.pow(config.backoffMultiplier, attempt - 1);

    // Cap at maximum delay
    const cappedDelay = Math.min(exponentialDelay, config.maxDelayMs);

    // Add jitter to prevent thundering herd
    const jitter = cappedDelay * config.jitterFactor * (Math.random() * 2 - 1);
    return Math.max(0, Math.round(cappedDelay + jitter));
  }

  /**
   * Sleep for specified milliseconds
   */
  private static sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Check if error is retryable
   */
  static isRetryable(error: any): boolean {
    if (!(error instanceof Error)) {
      return false;
    }

    // Network errors
    if (
      error.message.includes('ECONNREFUSED') ||
      error.message.includes('ECONNRESET') ||
      error.message.includes('ETIMEDOUT') ||
      error.message.includes('EHOSTUNREACH')
    ) {
      return true;
    }

    // Timeout errors
    if (error.message.includes('timeout') || error.message.includes('Timeout')) {
      return true;
    }

    // Rate limiting (429)
    if (error.message.includes('429')) {
      return true;
    }

    // Service unavailable (503, 502)
    if (error.message.includes('503') || error.message.includes('502')) {
      return true;
    }

    return false;
  }
}

/**
 * Circuit breaker pattern for preventing cascading failures
 */
export class CircuitBreaker {
  private failureCount = 0;
  private successCount = 0;
  private lastFailureTime: number | null = null;
  private state: 'closed' | 'open' | 'half-open' = 'closed';

  constructor(
    private failureThreshold: number = 5,
    private resetTimeoutMs: number = 60000,
    private successThreshold: number = 2,
    private label: string = 'CircuitBreaker'
  ) {}

  /**
   * Execute function with circuit breaker protection
   */
  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.state === 'open') {
      if (Date.now() - (this.lastFailureTime || 0) > this.resetTimeoutMs) {
        logger.info(`${this.label}: Transitioning to half-open state`);
        this.state = 'half-open';
        this.successCount = 0;
      } else {
        throw new Error(`${this.label}: Circuit breaker is OPEN`);
      }
    }

    try {
      const result = await fn();

      if (this.state === 'half-open') {
        this.successCount++;
        if (this.successCount >= this.successThreshold) {
          logger.info(
            `${this.label}: Transitioning to closed state after ${this.successCount} successes`
          );
          this.state = 'closed';
          this.failureCount = 0;
          this.successCount = 0;
        }
      } else {
        this.failureCount = 0;
      }

      return result;
    } catch (error) {
      this.failureCount++;
      this.lastFailureTime = Date.now();

      if (this.failureCount >= this.failureThreshold) {
        logger.warn(
          `${this.label}: Circuit breaker OPEN after ${this.failureCount} failures`,
          error instanceof Error ? error : new Error(String(error))
        );
        this.state = 'open';
      }

      throw error;
    }
  }

  /**
   * Get circuit breaker state
   */
  getState(): 'closed' | 'open' | 'half-open' {
    return this.state;
  }

  /**
   * Reset circuit breaker
   */
  reset(): void {
    this.state = 'closed';
    this.failureCount = 0;
    this.successCount = 0;
    this.lastFailureTime = null;
    logger.info(`${this.label}: Reset to closed state`);
  }
}
