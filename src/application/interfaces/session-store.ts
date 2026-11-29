/** A server-side refresh session. Only a hash of the current refresh token is ever stored. */
export interface RefreshSession {
  readonly id: string;
  readonly userId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
}

export interface RefreshSessionStore {
  create(session: RefreshSession): Promise<void>;
  find(id: string): Promise<RefreshSession | null>;
  replaceTokenHash(id: string, tokenHash: string, expiresAt: Date): Promise<void>;
  delete(id: string): Promise<void>;
}
