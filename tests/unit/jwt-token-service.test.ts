import { describe, expect, it } from 'vitest';
import { JwtTokenService } from '../../src/infrastructure/security/jwt-token-service.js';

const service = new JwtTokenService({
  accessSecret: 'access-secret-for-unit-tests-0123456789',
  refreshSecret: 'refresh-secret-for-unit-tests-0123456789',
  accessExpiresIn: '15m',
  refreshExpiresIn: '7d',
});

describe('JwtTokenService', () => {
  it('round-trips access token claims', () => {
    const token = service.signAccessToken({ sub: 'user-1', role: 'admin' });
    expect(service.verifyAccessToken(token)).toEqual({ sub: 'user-1', role: 'admin' });
  });

  it('round-trips refresh token claims', () => {
    const token = service.signRefreshToken({ sub: 'user-1', sid: 'session-9' });
    expect(service.verifyRefreshToken(token)).toEqual({ sub: 'user-1', sid: 'session-9' });
  });

  it('never accepts an access token as a refresh token', () => {
    const access = service.signAccessToken({ sub: 'user-1', role: 'user' });
    expect(() => service.verifyRefreshToken(access)).toThrow(/Invalid token/);
  });

  it('rejects tampered tokens', () => {
    const token = service.signAccessToken({ sub: 'user-1', role: 'user' });
    const tampered = `${token.slice(0, -2)}xx`;
    expect(() => service.verifyAccessToken(tampered)).toThrow(/Invalid token/);
  });
});
