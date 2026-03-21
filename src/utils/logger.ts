import { config } from '../config';

// Log levels
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

// Log entry interface
export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  context?: Record<string, any>;
  error?: Error;
}

// Logger class with multiple output targets
export class Logger {
  private static instance: Logger;
  private logLevel: LogLevel;
  private outputs: ((entry: LogEntry) => void)[] = [];

  private constructor() {
    this.logLevel = (config.logging.level as LogLevel) || 'info';
    this.addDefaultOutputs();
  }

  /**
   * Get or create logger instance (singleton)
   */
  static getInstance(): Logger {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }

  /**
   * Add console output
   */
  private addDefaultOutputs(): void {
    this.addOutput((entry) => {
      const prefix = `[${entry.timestamp}] [${entry.level.toUpperCase()}]`;
      const message = entry.message;
      const context = entry.context ? ` ${JSON.stringify(entry.context)}` : '';
      const errorMsg = entry.error ? `\n${entry.error.stack}` : '';

      const fullMessage = `${prefix} ${message}${context}${errorMsg}`;

      if (entry.level === 'error') {
        console.error(fullMessage);
      } else if (entry.level === 'warn') {
        console.warn(fullMessage);
      } else {
        console.log(fullMessage);
      }
    });
  }

  /**
   * Add custom output handler
   */
  addOutput(handler: (entry: LogEntry) => void): void {
    this.outputs.push(handler);
  }

  /**
   * Check if log level should be logged
   */
  private shouldLog(level: LogLevel): boolean {
    const levels: LogLevel[] = ['debug', 'info', 'warn', 'error'];
    const levelIndex = levels.indexOf(level);
    const currentLevelIndex = levels.indexOf(this.logLevel);
    return levelIndex >= currentLevelIndex;
  }

  /**
   * Create and dispatch log entry
   */
  private log(level: LogLevel, message: string, context?: Record<string, any>, error?: Error): void {
    if (!this.shouldLog(level)) {
      return;
    }

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      context,
      error,
    };

    this.outputs.forEach((output) => {
      try {
        output(entry);
      } catch (err) {
        console.error('Failed to write log output:', err);
      }
    });
  }

  /**
   * Log debug message
   */
  debug(message: string, context?: Record<string, any>): void {
    this.log('debug', message, context);
  }

  /**
   * Log info message
   */
  info(message: string, context?: Record<string, any>): void {
    this.log('info', message, context);
  }

  /**
   * Log warning message
   */
  warn(message: string, context?: Record<string, any>): void {
    this.log('warn', message, context);
  }

  /**
   * Log error message
   */
  error(message: string, error?: Error | string, context?: Record<string, any>): void {
    const err = typeof error === 'string' ? new Error(error) : error;
    this.log('error', message, context, err);
  }

  /**
   * Set log level
   */
  setLevel(level: LogLevel): void {
    this.logLevel = level;
  }

  /**
   * Get current log level
   */
  getLevel(): LogLevel {
    return this.logLevel;
  }

  /**
   * Clear all outputs
   */
  clearOutputs(): void {
    this.outputs = [];
  }

  /**
   * Reset logger to default state
   */
  reset(): void {
    this.clearOutputs();
    this.logLevel = 'info';
    this.addDefaultOutputs();
  }
}

// Export singleton instance
export const logger = Logger.getInstance();
