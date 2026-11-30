import mongoose from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConflictError } from '@domain/errors/app-error.js';
import type { PostgresProvider } from '@infrastructure/database/providers/postgres-provider.js';
import type { RedisProvider } from '@infrastructure/database/providers/redis-provider.js';
import { InMemorySessionStore } from '@infrastructure/repositories/in-memory-session-store.js';
import { InMemoryUserRepository } from '@infrastructure/repositories/in-memory-user-repository.js';
import { MongoUserRepository } from '@infrastructure/repositories/mongo-user-repository.js';
import { PostgresUserRepository } from '@infrastructure/repositories/postgres-user-repository.js';
import { RedisSessionStore } from '@infrastructure/repositories/redis-session-store.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('InMemoryUserRepository', () => {
  it('rejects a duplicate email at the repository level', async () => {
    const repo = new InMemoryUserRepository();
    const record = { email: 'a@x.co', name: 'A', passwordHash: 'h', role: 'regular' as const };
    await repo.create(record);
    await expect(repo.create(record)).rejects.toBeInstanceOf(ConflictError);
  });

  it('returns null for unknown IDs and emails', async () => {
    const repo = new InMemoryUserRepository();
    expect(await repo.findById('nope')).toBeNull();
    expect(await repo.findByEmail('nope@x.co')).toBeNull();
  });
});

describe('InMemorySessionStore', () => {
  const session = (overrides: Partial<{ expiresAt: Date }> = {}) => ({
    id: 's1',
    userId: 'u1',
    tokenHash: 'h1',
    expiresAt: new Date(Date.now() + 60_000),
    ...overrides,
  });

  it('removes and hides expired sessions on lookup', async () => {
    const store = new InMemorySessionStore();
    await store.create(session({ expiresAt: new Date(Date.now() - 1_000) }));
    expect(await store.find('s1')).toBeNull();
  });

  it('replaces the token hash and expiry', async () => {
    const store = new InMemorySessionStore();
    await store.create(session());
    const later = new Date(Date.now() + 120_000);
    await store.replaceTokenHash('s1', 'h2', later);
    expect(await store.find('s1')).toMatchObject({ tokenHash: 'h2', expiresAt: later });
  });

  it('ignores replacement for a missing session', async () => {
    const store = new InMemorySessionStore();
    await expect(store.replaceTokenHash('missing', 'h', new Date())).resolves.toBeUndefined();
  });

  it('deletes sessions', async () => {
    const store = new InMemorySessionStore();
    await store.create(session());
    await store.delete('s1');
    expect(await store.find('s1')).toBeNull();
  });
});

describe('PostgresUserRepository', () => {
  const row = {
    id: 'u1',
    email: 'ada@example.com',
    name: 'Ada',
    password_hash: 'hash',
    role: 'regular',
    created_at: new Date(0),
    updated_at: new Date(0),
  };

  function repoWith(query: ReturnType<typeof vi.fn>) {
    const provider = { getPool: () => ({ query }) } as unknown as PostgresProvider;
    return new PostgresUserRepository(provider);
  }

  it('maps a row to a user, including passwordHash', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [row] });
    const user = await repoWith(query).create({
      email: 'ada@example.com',
      name: 'Ada',
      passwordHash: 'hash',
      role: 'regular',
    });
    expect(user).toMatchObject({ id: 'u1', passwordHash: 'hash', role: 'regular' });
  });

  it('turns a unique violation into a ConflictError', async () => {
    const dup = Object.assign(new Error('duplicate'), { code: '23505' });
    const query = vi.fn().mockRejectedValueOnce(dup);
    await expect(
      repoWith(query).create({ email: 'a@x.co', name: 'A', passwordHash: 'h', role: 'regular' }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('fails loudly when INSERT returns no row', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [] });
    await expect(
      repoWith(query).create({ email: 'a@x.co', name: 'A', passwordHash: 'h', role: 'regular' }),
    ).rejects.toThrow(/INSERT/);
  });

  it('rethrows unexpected create errors', async () => {
    const query = vi.fn().mockRejectedValueOnce(new Error('connection reset'));
    await expect(
      repoWith(query).create({ email: 'a@x.co', name: 'A', passwordHash: 'h', role: 'regular' }),
    ).rejects.toThrow('connection reset');
  });

  it('finds a user by ID and maps the row', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [row] });
    expect(await repoWith(query).findById('u1')).toMatchObject({ email: 'ada@example.com' });
  });

  it('returns null for a malformed UUID', async () => {
    const query = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('invalid uuid'), { code: '22P02' }));
    expect(await repoWith(query).findById('not-a-uuid')).toBeNull();
  });

  it('rethrows unexpected lookup errors', async () => {
    const query = vi.fn().mockRejectedValueOnce(new Error('timeout'));
    await expect(repoWith(query).findById('u1')).rejects.toThrow('timeout');
  });

  it('returns null when no user matches the email', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [] });
    expect(await repoWith(query).findByEmail('none@x.co')).toBeNull();
  });

  it('parses the window-function total', async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [
        { ...row, total: '2' },
        { ...row, id: 'u2', total: '2' },
      ],
    });
    const result = await repoWith(query).list({ offset: 0, limit: 10 });
    expect(result.total).toBe(2);
    expect(result.items).toHaveLength(2);
  });

  it('returns zero total for an empty table', async () => {
    const query = vi.fn().mockResolvedValueOnce({ rows: [] });
    expect(await repoWith(query).list({ offset: 0, limit: 10 })).toEqual({ items: [], total: 0 });
  });
});

describe('RedisSessionStore', () => {
  function fakeRedis() {
    const store = new Map<string, string>();
    const client = {
      get: vi.fn(async (key: string) => store.get(key) ?? null),
      set: vi.fn(async (key: string, value: string, ..._rest: unknown[]) => {
        store.set(key, value);
        return 'OK';
      }),
      del: vi.fn(async (key: string) => (store.delete(key) ? 1 : 0)),
    };
    const provider = { getClient: () => client } as unknown as RedisProvider;
    return { store, client, provider };
  }

  const session = {
    id: 's1',
    userId: 'u1',
    tokenHash: 'h1',
    expiresAt: new Date(Date.now() + 60_000),
  };

  it('creates and finds a session with a PX expiry', async () => {
    const { client, provider } = fakeRedis();
    const sessions = new RedisSessionStore(provider);
    await sessions.create(session);

    expect(client.set.mock.calls[0]?.[2]).toBe('PX');
    expect(await sessions.find('s1')).toMatchObject({ id: 's1', userId: 'u1', tokenHash: 'h1' });
  });

  it('returns null for missing or malformed values', async () => {
    const { store, provider } = fakeRedis();
    const sessions = new RedisSessionStore(provider);
    expect(await sessions.find('missing')).toBeNull();

    store.set('refresh-session:bad', 'not-json');
    expect(await sessions.find('bad')).toBeNull();

    store.set('refresh-session:shape', JSON.stringify({ unexpected: true }));
    expect(await sessions.find('shape')).toBeNull();
  });

  it('replaces the token hash of an existing session', async () => {
    const { provider } = fakeRedis();
    const sessions = new RedisSessionStore(provider);
    await sessions.create(session);
    await sessions.replaceTokenHash('s1', 'h2', new Date(Date.now() + 120_000));
    expect(await sessions.find('s1')).toMatchObject({ tokenHash: 'h2' });
  });

  it('skips the write when replacing a missing session', async () => {
    const { client, provider } = fakeRedis();
    const sessions = new RedisSessionStore(provider);
    await sessions.replaceTokenHash('missing', 'h', new Date());
    expect(client.set).not.toHaveBeenCalled();
  });

  it('deletes a session by key', async () => {
    const { client, provider } = fakeRedis();
    const sessions = new RedisSessionStore(provider);
    await sessions.create(session);
    await sessions.delete('s1');
    expect(client.del).toHaveBeenCalledWith('refresh-session:s1');
    expect(await sessions.find('s1')).toBeNull();
  });
});

describe('MongoUserRepository', () => {
  const UserModel = mongoose.model('User');
  const userId = new mongoose.Types.ObjectId();
  const doc = {
    _id: userId,
    email: 'ada@example.com',
    name: 'Ada',
    passwordHash: 'hash',
    role: 'regular' as const,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };

  /** Mimics a chained Mongoose query that ends in lean().exec(). */
  function query(result: unknown) {
    const q: {
      sort: () => unknown;
      skip: () => unknown;
      limit: () => unknown;
      lean: () => unknown;
    } = {
      sort: () => q,
      skip: () => q,
      limit: () => q,
      lean: () => ({ exec: async () => result }),
    };
    return q;
  }

  it('returns null for an invalid ObjectId without querying', async () => {
    const find = vi.spyOn(UserModel, 'findById');
    expect(await new MongoUserRepository().findById('not-an-id')).toBeNull();
    expect(find).not.toHaveBeenCalled();
  });

  it('finds a user by ID', async () => {
    vi.spyOn(UserModel, 'findById').mockReturnValue(query(doc) as never);
    expect(await new MongoUserRepository().findById(userId.toHexString())).toMatchObject({
      id: userId.toHexString(),
      email: 'ada@example.com',
    });
  });

  it('finds a user by email', async () => {
    vi.spyOn(UserModel, 'findOne').mockReturnValue(query(doc) as never);
    expect(await new MongoUserRepository().findByEmail('ada@example.com')).toMatchObject({
      role: 'regular',
    });
  });

  it('creates a user from the saved document', async () => {
    vi.spyOn(UserModel, 'create').mockResolvedValue({ toObject: () => doc } as never);
    const user = await new MongoUserRepository().create({
      email: 'ada@example.com',
      name: 'Ada',
      passwordHash: 'hash',
      role: 'regular',
    });
    expect(user.id).toBe(userId.toHexString());
  });

  it('turns a duplicate key error into a ConflictError', async () => {
    vi.spyOn(UserModel, 'create').mockRejectedValue({ code: 11000 });
    await expect(
      new MongoUserRepository().create({
        email: 'a@x.co',
        name: 'A',
        passwordHash: 'h',
        role: 'regular',
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('rethrows unexpected create errors', async () => {
    vi.spyOn(UserModel, 'create').mockRejectedValue(new Error('write failed'));
    await expect(
      new MongoUserRepository().create({
        email: 'a@x.co',
        name: 'A',
        passwordHash: 'h',
        role: 'regular',
      }),
    ).rejects.toThrow('write failed');
  });

  it('lists users with a total count', async () => {
    vi.spyOn(UserModel, 'find').mockReturnValue(query([doc]) as never);
    vi.spyOn(UserModel, 'countDocuments').mockReturnValue({ exec: async () => 5 } as never);
    const result = await new MongoUserRepository().list({ offset: 0, limit: 1 });
    expect(result).toMatchObject({ total: 5 });
    expect(result.items).toHaveLength(1);
  });
});
