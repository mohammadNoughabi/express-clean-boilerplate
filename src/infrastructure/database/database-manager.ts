import type { Logger } from 'pino';
import type { DatabaseProvider, ProviderHealth } from '@infrastructure/database/types.js';

/** Registers providers, connects them at startup, reports health, and closes them on shutdown. */
export class DatabaseManager {
  private readonly providers = new Map<string, DatabaseProvider>();
  private readonly connected = new Set<string>();

  constructor(private readonly logger: Logger) {}

  register(provider: DatabaseProvider): this {
    if (this.providers.has(provider.name)) {
      throw new Error(`Database provider "${provider.name}" is already registered`);
    }
    this.providers.set(provider.name, provider);
    return this;
  }

  /**
   * Connects every registered provider. Required providers that fail abort startup.
   * Optional providers that fail are logged and skipped.
   */
  async initialize(): Promise<void> {
    for (const provider of this.providers.values()) {
      try {
        await provider.connect();
        this.connected.add(provider.name);
        this.logger.info({ provider: provider.name }, 'Database provider connected');
      } catch (error) {
        if (provider.required) {
          this.logger.fatal(
            { provider: provider.name, err: error },
            'Required database unavailable',
          );
          await this.shutdown();
          throw new Error(`Required database "${provider.name}" is unavailable`, { cause: error });
        }
        this.logger.warn(
          { provider: provider.name, err: error },
          'Optional database unavailable; continuing without it',
        );
      }
    }
  }

  isConnected(name: string): boolean {
    return this.connected.has(name);
  }

  /** Returns a connected provider. Throws when the provider is not registered or not connected. */
  // The type parameter narrows the return type for callers, which is its only purpose.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
  get<T extends DatabaseProvider>(name: string): T {
    const provider = this.providers.get(name);
    if (!provider || !this.connected.has(name)) {
      throw new Error(`Database provider "${name}" is not connected`);
    }
    return provider as T;
  }

  async health(): Promise<ProviderHealth[]> {
    return Promise.all(
      [...this.providers.values()].map(async (provider): Promise<ProviderHealth> => {
        if (!this.connected.has(provider.name)) {
          return {
            name: provider.name,
            required: provider.required,
            status: provider.required ? 'down' : 'disabled',
          };
        }
        const startedAt = performance.now();
        try {
          await provider.healthCheck();
          return {
            name: provider.name,
            required: provider.required,
            status: 'up',
            latencyMs: Math.round(performance.now() - startedAt),
          };
        } catch (error) {
          this.logger.warn({ provider: provider.name, err: error }, 'Database health check failed');
          return { name: provider.name, required: provider.required, status: 'down' };
        }
      }),
    );
  }

  /** Disconnects all connected providers. Failures are logged so one provider cannot block the others. */
  async shutdown(): Promise<void> {
    const names = [...this.connected];
    await Promise.allSettled(
      names.map(async (name) => {
        const provider = this.providers.get(name);
        if (!provider) return;
        try {
          await provider.disconnect();
          this.logger.info({ provider: name }, 'Database provider disconnected');
        } catch (error) {
          this.logger.error(
            { provider: name, err: error },
            'Error disconnecting database provider',
          );
        }
      }),
    );
    this.connected.clear();
  }
}
