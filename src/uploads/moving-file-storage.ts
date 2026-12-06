import { Logger } from '@nestjs/common';
import type { FileStorage } from './file-storage.js';
import type { LocalFileStorage } from './local-file-storage.js';
import type { R2FileStorage } from './r2-file-storage.js';

const TYPES: Record<string, string> = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  pdf: 'application/pdf',
};

const typeOf = (path: string) =>
  TYPES[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';

// Files are kept in R2. Ones saved on the server's own disk before R2 was set up are still
// found there, and are copied into R2 the first time they are asked for, so no photo goes
// missing while they move.
export class MovingFileStorage implements FileStorage {
  private readonly logger = new Logger(MovingFileStorage.name);

  constructor(
    private readonly r2: R2FileStorage,
    private readonly disk: LocalFileStorage,
  ) {}

  save(path: string, bytes: Buffer, contentType: string) {
    return this.r2.save(path, bytes, contentType);
  }

  async read(path: string) {
    const kept = await this.r2.read(path);
    if (kept) return kept;
    const old = await this.disk.read(path);
    if (!old) return null;
    await this.r2
      .save(path, old, typeOf(path))
      .catch((error: Error) => this.logger.warn(`Couldn't copy ${path} to R2: ${error.message}`));
    return old;
  }

  // Copies every file still on the disk into R2, so they are safe before the disk goes.
  async moveAll() {
    const paths = await this.disk.paths();
    let copied = 0;
    for (const path of paths) {
      try {
        if (await this.r2.has(path)) continue;
        const bytes = await this.disk.read(path);
        if (!bytes) continue;
        await this.r2.save(path, bytes, typeOf(path));
        copied += 1;
      } catch (error) {
        this.logger.warn(`Couldn't copy ${path} to R2: ${(error as Error).message}`);
      }
    }
    this.logger.log(`${paths.length} files on the disk, ${copied} copied to R2`);
  }
}
