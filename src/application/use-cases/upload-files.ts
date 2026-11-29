import type { FileInput, FileStorage, StoredFile } from '../interfaces/file-storage.js';

export class UploadFilesUseCase {
  constructor(private readonly storage: FileStorage) {}

  async execute(files: readonly FileInput[]): Promise<StoredFile[]> {
    return Promise.all(files.map((file) => this.storage.save(file)));
  }
}
