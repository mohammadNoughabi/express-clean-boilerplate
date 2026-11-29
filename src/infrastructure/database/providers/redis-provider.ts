import { Redis } from 'ioredis';
import type { DatabaseProvider } from '@infrastructure/database/types.js';

export class RedisProvider implements DatabaseProvider {
  readonly name = 'redis';
  readonly required: boolean;
  private client: Redis | undefined;

  constructor(
    private readonly url: string,
    required: boolean,
  ) {
    this.required = required;
  }

  async connect(): Promise<void> {
    const client = new Redis(this.url, {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      connectTimeout: 5_000,
    });
    try {
      await client.connect();
      await client.ping();
      this.client = client;
    } catch (error) {
      client.disconnect();
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.quit();
      this.client = undefined;
    }
  }

  async healthCheck(): Promise<void> {
    // ioredis rejects on connection failure, so a resolved PING means the server answered.
    await this.getClient().ping();
  }

  getClient(): Redis {
    if (!this.client) {
      throw new Error('Redis is not connected');
    }
    return this.client;
  }
}
