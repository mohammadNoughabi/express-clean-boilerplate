/**
 * Contract every database provider implements.
 * To add a database: implement this interface, register it in create-providers.ts. Nothing else changes.
 */
export interface DatabaseProvider {
  /** Stable identifier used for lookups and health reports (e.g. "postgres"). */
  readonly name: string;
  /** When true, a failed connection prevents the application from starting. */
  readonly required: boolean;
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  /** Resolves when the database answers; throws otherwise. Must not expose connection details. */
  healthCheck(): Promise<void>;
}

export type ProviderStatus = 'up' | 'down' | 'disabled';

export interface ProviderHealth {
  readonly name: string;
  readonly required: boolean;
  readonly status: ProviderStatus;
  readonly latencyMs?: number;
}
