import { Pool } from 'pg';
import type { DatabaseProvider } from '@infrastructure/database/types.js';

/** Idempotent schema migrations, applied in order at connect time. Append new statements; never edit old ones. */
const MIGRATIONS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'regular',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
];

export class PostgresProvider implements DatabaseProvider {
  readonly name = 'postgres';
  readonly required: boolean;
  private pool: Pool | undefined;

  constructor(
    private readonly url: string,
    required: boolean,
  ) {
    this.required = required;
  }

  async connect(): Promise<void> {
    const parsed = new URL(this.url);
    if (!parsed.password) {
      throw new Error('POSTGRES_URL has no password. Use postgres://user:password@host:5432/db');
    }

    const pool = new Pool({ connectionString: this.url, max: 10, connectionTimeoutMillis: 5_000 });
    try {
      await pool.query('SELECT 1');
      for (const statement of MIGRATIONS) {
        await pool.query(statement);
      }
      this.pool = pool;
    } catch (error) {
      await pool.end().catch(() => undefined);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    await this.pool?.end();
    this.pool = undefined;
  }

  async healthCheck(): Promise<void> {
    await this.getPool().query('SELECT 1');
  }

  getPool(): Pool {
    if (!this.pool) {
      throw new Error('PostgreSQL is not connected');
    }
    return this.pool;
  }
}
