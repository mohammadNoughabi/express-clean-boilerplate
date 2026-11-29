/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment -- Mongoose schema definitions are plain config objects by design */
import mongoose from 'mongoose';
import { USER_ROLES, type User, type UserRole } from '../../domain/entities/user.js';
import { ConflictError } from '../../domain/errors/app-error.js';
import type {
  NewUserRecord,
  UserListQuery,
  UserRepository,
} from '../../domain/interfaces/user-repository.js';

interface UserDocument {
  _id: mongoose.Types.ObjectId;
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: [...USER_ROLES], default: 'user' },
  },
  { timestamps: true, versionKey: false },
);

const UserModel = mongoose.model<UserDocument>('User', userSchema);

const DUPLICATE_KEY = 11000;

function hasErrorCode(error: unknown, code: number): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

function toUser(doc: UserDocument): User {
  return {
    id: doc._id.toHexString(),
    email: doc.email,
    name: doc.name,
    role: doc.role,
    passwordHash: doc.passwordHash,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class MongoUserRepository implements UserRepository {
  async create(record: NewUserRecord): Promise<User> {
    try {
      const doc = await UserModel.create(record);
      return toUser(doc.toObject());
    } catch (error) {
      if (hasErrorCode(error, DUPLICATE_KEY)) {
        throw new ConflictError('An account with this email already exists');
      }
      throw error;
    }
  }

  async findById(id: string): Promise<User | null> {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await UserModel.findById(id).lean<UserDocument>().exec();
    return doc ? toUser(doc) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const doc = await UserModel.findOne({ email }).lean<UserDocument>().exec();
    return doc ? toUser(doc) : null;
  }

  async list({ offset, limit }: UserListQuery): Promise<{ items: User[]; total: number }> {
    const [docs, total] = await Promise.all([
      UserModel.find()
        .sort({ createdAt: 1, _id: 1 })
        .skip(offset)
        .limit(limit)
        .lean<UserDocument[]>()
        .exec(),
      UserModel.countDocuments().exec(),
    ]);
    return { items: docs.map(toUser), total };
  }
}
