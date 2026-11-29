import type { User, UserRole } from '@domain/entities/user.js';

export interface NewUserRecord {
  readonly email: string;
  readonly name: string;
  readonly passwordHash: string;
  readonly role: UserRole;
}

export interface UserListQuery {
  readonly offset: number;
  readonly limit: number;
}

/** Persistence port for users. Implemented by infrastructure adapters; the domain never knows which database is used. */
export interface UserRepository {
  create(record: NewUserRecord): Promise<User>;
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  list(query: UserListQuery): Promise<{ items: User[]; total: number }>;
}
