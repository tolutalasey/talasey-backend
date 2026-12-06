import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LocalFileStorage } from './local-file-storage.js';
import { MovingFileStorage } from './moving-file-storage.js';
import type { R2FileStorage } from './r2-file-storage.js';

function fakeR2() {
  const files = new Map<string, Buffer>();
  const r2 = {
    save: async (path: string, bytes: Buffer) => void files.set(path, bytes),
    read: async (path: string) => files.get(path) ?? null,
    has: async (path: string) => files.has(path),
  };
  return { files, r2: r2 as unknown as R2FileStorage };
}

async function oldDisk() {
  const disk = new LocalFileStorage(await mkdtemp(join(tmpdir(), 'uploads-')));
  await disk.save('media/a.webp', Buffer.from('a'));
  await disk.save('media/b.pdf', Buffer.from('b'));
  return disk;
}

describe('MovingFileStorage', () => {
  it('finds a file left on the disk and copies it into R2', async () => {
    const { files, r2 } = fakeR2();
    const storage = new MovingFileStorage(r2, await oldDisk());

    expect((await storage.read('media/a.webp'))?.toString()).toBe('a');
    expect(files.has('media/a.webp')).toBe(true);
    expect(await storage.read('media/missing.webp')).toBeNull();
  });

  it('copies everything on the disk into R2 once', async () => {
    const { files, r2 } = fakeR2();
    const storage = new MovingFileStorage(r2, await oldDisk());

    await storage.moveAll();
    expect([...files.keys()].sort()).toEqual(['media/a.webp', 'media/b.pdf']);
  });

  it('saves new files to R2 only', async () => {
    const { files, r2 } = fakeR2();
    const disk = await oldDisk();
    const storage = new MovingFileStorage(r2, disk);

    await storage.save('media/new.webp', Buffer.from('n'), 'image/webp');
    expect(files.has('media/new.webp')).toBe(true);
    expect(await disk.read('media/new.webp')).toBeNull();
  });
});
