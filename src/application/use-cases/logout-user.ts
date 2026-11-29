import type { SessionManager } from '../services/session-manager.js';

export class LogoutUserUseCase {
  constructor(private readonly sessions: SessionManager) {}

  async execute(refreshToken: string | undefined): Promise<void> {
    if (refreshToken) {
      await this.sessions.revoke(refreshToken);
    }
  }
}
