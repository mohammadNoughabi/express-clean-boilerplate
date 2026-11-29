import pino, { type Logger, type LoggerOptions } from 'pino';
import { getConfig } from '../../config/config.js';

/** Paths whose values must never appear in logs. */
export const REDACT_PATHS: string[] = [
  'password',
  '*.password',
  'passwordHash',
  '*.passwordHash',
  'token',
  '*.token',
  'accessToken',
  '*.accessToken',
  'refreshToken',
  '*.refreshToken',
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
];

export function createLoggerOptions(level: LoggerOptions['level'], pretty: boolean): LoggerOptions {
  return {
    level,
    redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
    base: { service: 'express-clean-boilerplate' },
    timestamp: pino.stdTimeFunctions.isoTime,
    ...(pretty
      ? {
          transport: {
            target: 'pino-pretty',
            options: { colorize: true, translateTime: 'SYS:HH:MM:ss' },
          },
        }
      : {}),
  };
}

let instance: Logger | undefined;

/** Shared application logger: pretty output in development, JSON elsewhere. */
export function getLogger(): Logger {
  if (!instance) {
    const config = getConfig();
    instance = pino(createLoggerOptions(config.logging.level, config.env === 'development'));
  }
  return instance;
}
