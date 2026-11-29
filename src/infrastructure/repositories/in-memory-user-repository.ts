import { randomUUID } from 'node:crypto';
import type { User } from '../../domain/entities/user.js';
import { ConflictError } from '../../domain/errors/app-error.js';
import type {
  NewUserRecord,
  UserListQuery,
  UserRepository,
} from '../../domain/interfaces/user-repository.js';

/** Non-persistent adapter for tests and local experiments. Not for production use. */
export class InMemoryUserRepository implements UserRepository {
  private readonly users = new Map<string, User>();

  async create(record: NewUserRecord): Promise<User> {
    if (this.findByEmailSync(record.email)) {
      throw new ConflictError('An account with this email already exists');
    }
    const now = new Date();
    const user: User = { id: randomUUID(), ...record, createdAt: now, updatedAt: now };
    this.users.set(user.id, user);
    return user;
  }

  async findById(id: string): Promise<User | null> {
    return this.users.get(id) ?? null;
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.findByEmailSync(email);
  }

  async list({ offset, limit }: UserListQuery): Promise<{ items: User[]; total: number }> {
    const all = [...this.users.values()].sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
    );
    return { items: all.slice(offset, offset + limit), total: all.length };
  }

  private findByEmailSync(email: string): User | null {
    return [...this.users.values()].find((user) => user.email === email) ?? null;
  }
}
