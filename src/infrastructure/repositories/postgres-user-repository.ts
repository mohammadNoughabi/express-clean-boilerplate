import type { User, UserRole } from '../../domain/entities/user.js';
import { ConflictError } from '../../domain/errors/app-error.js';
import type {
  NewUserRecord,
  UserListQuery,
  UserRepository,
} from '../../domain/interfaces/user-repository.js';
import type { PostgresProvider } from '../database/providers/postgres-provider.js';

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
  created_at: Date;
  updated_at: Date;
}

const UNIQUE_VIOLATION = '23505';
const INVALID_TEXT_REPRESENTATION = '22P02';

function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    passwordHash: row.password_hash,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class PostgresUserRepository implements UserRepository {
  constructor(private readonly provider: PostgresProvider) {}

  async create(record: NewUserRecord): Promise<User> {
    try {
      const { rows } = await this.provider.getPool().query<UserRow>(
        `INSERT INTO users (email, name, password_hash, role)
         VALUES ($1, $2, $3, $4)
         RETURNING id, email, name, password_hash, role, created_at, updated_at`,
        [record.email, record.name, record.passwordHash, record.role],
      );
      const row = rows[0];
      if (!row) throw new Error('INSERT did not return a row');
      return toUser(row);
    } catch (error) {
      if (hasErrorCode(error, UNIQUE_VIOLATION)) {
        throw new ConflictError('An account with this email already exists');
      }
      throw error;
    }
  }

  async findById(id: string): Promise<User | null> {
    try {
      const { rows } = await this.provider
        .getPool()
        .query<UserRow>('SELECT * FROM users WHERE id = $1', [id]);
      return rows[0] ? toUser(rows[0]) : null;
    } catch (error) {
      if (hasErrorCode(error, INVALID_TEXT_REPRESENTATION)) return null;
      throw error;
    }
  }

  async findByEmail(email: string): Promise<User | null> {
    const { rows } = await this.provider
      .getPool()
      .query<UserRow>('SELECT * FROM users WHERE email = $1', [email]);
    return rows[0] ? toUser(rows[0]) : null;
  }

  async list({ offset, limit }: UserListQuery): Promise<{ items: User[]; total: number }> {
    const { rows } = await this.provider.getPool().query<UserRow & { total: string }>(
      `SELECT *, COUNT(*) OVER() AS total
       FROM users
       ORDER BY created_at ASC, id ASC
       LIMIT $1 OFFSET $2`,
      [limit, offset],
    );
    return {
      items: rows.map(toUser),
      total: rows[0] ? Number(rows[0].total) : 0,
    };
  }
}
