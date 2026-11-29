import type {
  RefreshSession,
  RefreshSessionStore,
} from '../../application/interfaces/session-store.js';

/** Single-process session store. Use the Redis store when running more than one instance. */
export class InMemorySessionStore implements RefreshSessionStore {
  private readonly sessions = new Map<string, RefreshSession>();

  async create(session: RefreshSession): Promise<void> {
    this.sessions.set(session.id, session);
  }

  async find(id: string): Promise<RefreshSession | null> {
    const session = this.sessions.get(id);
    if (session && session.expiresAt.getTime() <= Date.now()) {
      this.sessions.delete(id);
      return null;
    }
    return session ?? null;
  }

  async replaceTokenHash(id: string, tokenHash: string, expiresAt: Date): Promise<void> {
    const session = this.sessions.get(id);
    if (session) {
      this.sessions.set(id, { ...session, tokenHash, expiresAt });
    }
  }

  async delete(id: string): Promise<void> {
    this.sessions.delete(id);
  }
}
