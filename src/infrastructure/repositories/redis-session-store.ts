import { z } from 'zod';
import type { RefreshSession, RefreshSessionStore } from '@application/interfaces/session-store.js';
import type { RedisProvider } from '@infrastructure/database/providers/redis-provider.js';

const storedSessionSchema = z.object({
  userId: z.string(),
  tokenHash: z.string(),
  expiresAt: z.iso.datetime(),
});

const KEY_PREFIX = 'refresh-session:';

/** Redis-backed sessions with native key expiry, shared across application instances. */
export class RedisSessionStore implements RefreshSessionStore {
  constructor(private readonly provider: RedisProvider) {}

  async create(session: RefreshSession): Promise<void> {
    await this.write(session.id, session.userId, session.tokenHash, session.expiresAt);
  }

  async find(id: string): Promise<RefreshSession | null> {
    const raw = await this.provider.getClient().get(this.key(id));
    if (!raw) return null;
    let json: unknown;
    try {
      json = JSON.parse(raw);
    } catch {
      return null;
    }
    const parsed = storedSessionSchema.safeParse(json);
    if (!parsed.success) return null;
    return {
      id,
      userId: parsed.data.userId,
      tokenHash: parsed.data.tokenHash,
      expiresAt: new Date(parsed.data.expiresAt),
    };
  }

  async replaceTokenHash(id: string, tokenHash: string, expiresAt: Date): Promise<void> {
    const existing = await this.find(id);
    if (existing) {
      await this.write(id, existing.userId, tokenHash, expiresAt);
    }
  }

  async delete(id: string): Promise<void> {
    await this.provider.getClient().del(this.key(id));
  }

  private async write(
    id: string,
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void> {
    const ttlMs = Math.max(1, expiresAt.getTime() - Date.now());
    const value = JSON.stringify({ userId, tokenHash, expiresAt: expiresAt.toISOString() });
    await this.provider.getClient().set(this.key(id), value, 'PX', ttlMs);
  }

  private key(id: string): string {
    return `${KEY_PREFIX}${id}`;
  }
}
