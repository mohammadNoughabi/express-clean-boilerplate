import mongoose from 'mongoose';
import type { DatabaseProvider } from '@infrastructure/database/types.js';

export class MongoProvider implements DatabaseProvider {
  readonly name = 'mongo';
  readonly required: boolean;

  constructor(
    private readonly uri: string,
    required: boolean,
  ) {
    this.required = required;
  }

  async connect(): Promise<void> {
    await mongoose.connect(this.uri, { serverSelectionTimeoutMS: 5_000 });
  }

  async disconnect(): Promise<void> {
    await mongoose.disconnect();
  }

  async healthCheck(): Promise<void> {
    const db = mongoose.connection.db;
    if (!db || mongoose.connection.readyState !== mongoose.ConnectionStates.connected) {
      throw new Error('MongoDB connection is not ready');
    }
    await db.admin().ping();
  }
}
