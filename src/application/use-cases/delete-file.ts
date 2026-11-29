import type { FileStorage } from '../interfaces/file-storage.js';

export class DeleteFileUseCase {
  constructor(private readonly storage: FileStorage) {}

  async execute(key: string): Promise<void> {
    await this.storage.delete(key);
  }
}
