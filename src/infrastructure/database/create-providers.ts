import type { Logger } from 'pino';
import type { AppConfig } from '../../config/config.js';
import { DatabaseManager } from './database-manager.js';
import { MongoProvider } from './providers/mongo-provider.js';
import { PostgresProvider } from './providers/postgres-provider.js';
import { RedisProvider } from './providers/redis-provider.js';

/** Composition point for database providers. Only providers with a configured URL are registered. */
export function createDatabaseManager(config: AppConfig, logger: Logger): DatabaseManager {
  const manager = new DatabaseManager(logger);
  const { mongo, postgres, redis } = config.databases;

  if (mongo) manager.register(new MongoProvider(mongo.uri, mongo.required));
  if (postgres) manager.register(new PostgresProvider(postgres.url, postgres.required));
  if (redis) manager.register(new RedisProvider(redis.url, redis.required));

  return manager;
}
