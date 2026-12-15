import { Injectable } from '@nestjs/common';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

/** Blob storage for uploaded files. S3 replaces these bindings in AWS. */
export abstract class FileStorage {
  abstract put(key: string, data: Buffer): Promise<void>;
  abstract get(key: string): Promise<Buffer | undefined>;
  abstract delete(key: string): Promise<void>;
}

/** Development default: files live as long as the process (like the memory DB). */
@Injectable()
export class MemoryFileStorage extends FileStorage {
  private readonly files = new Map<string, Buffer>();
  async put(key: string, data: Buffer) {
    this.files.set(key, data);
  }
  async get(key: string) {
    return this.files.get(key);
  }
  async delete(key: string) {
    this.files.delete(key);
  }
}

/** Local folder storage, used when UPLOAD_DIR is set. */
export class DiskFileStorage extends FileStorage {
  private readonly root: string;
  constructor(root: string) {
    super();
    this.root = resolve(root);
  }
  private path(key: string) {
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root + sep)) throw new Error('Invalid storage key.');
    return p;
  }
  async put(key: string, data: Buffer) {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, data);
  }
  async get(key: string) {
    return readFile(this.path(key)).catch(() => undefined);
  }
  async delete(key: string) {
    await rm(this.path(key), { force: true });
  }
}
