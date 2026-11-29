import { toPublicUser, type AuthResult } from '../dtos/user-dto.js';
import type { SessionManager } from '../services/session-manager.js';

export class RefreshSessionUseCase {
  constructor(private readonly sessions: SessionManager) {}

  async execute(refreshToken: string): Promise<AuthResult> {
    const { user, tokens } = await this.sessions.rotate(refreshToken);
    return { user: toPublicUser(user), tokens };
  }
}
