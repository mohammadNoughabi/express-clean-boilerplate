export interface FileInput {
  readonly originalName: string;
  readonly mimeType: string;
  readonly buffer: Buffer;
}

export interface StoredFile {
  readonly key: string;
  readonly mimeType: string;
  readonly size: number;
  readonly originalName: string;
}

/** Storage port. Local disk today; S3-compatible or other providers implement the same contract. */
export interface FileStorage {
  save(input: FileInput): Promise<StoredFile>;
  delete(key: string): Promise<void>;
}
