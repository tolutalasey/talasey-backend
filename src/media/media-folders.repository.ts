import { Inject, Injectable } from '@nestjs/common';
import { asc, count, eq, isNotNull } from 'drizzle-orm';
import type { Database } from '../database/client.js';
import { DATABASE } from '../database/database.module.js';
import { mediaFiles, mediaFolders } from '../database/schema/index.js';

export type FolderRow = typeof mediaFolders.$inferSelect;
export type NewFolder = typeof mediaFolders.$inferInsert;

@Injectable()
export class MediaFoldersRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  all(): Promise<FolderRow[]> {
    return this.db.select().from(mediaFolders).orderBy(asc(mediaFolders.name));
  }

  async find(id: string): Promise<FolderRow | null> {
    const [row] = await this.db.select().from(mediaFolders).where(eq(mediaFolders.id, id));
    return row ?? null;
  }

  async fileCounts(): Promise<Map<string, number>> {
    const rows = await this.db
      .select({ folderId: mediaFiles.folderId, files: count() })
      .from(mediaFiles)
      .where(isNotNull(mediaFiles.folderId))
      .groupBy(mediaFiles.folderId);
    return new Map(rows.map((row) => [row.folderId ?? '', row.files]));
  }

  async insert(row: NewFolder): Promise<FolderRow> {
    const [saved] = await this.db.insert(mediaFolders).values(row).returning();
    if (!saved) throw new Error('The folder was not saved');
    return saved;
  }

  async update(id: string, change: Partial<NewFolder>): Promise<FolderRow | null> {
    const [saved] = await this.db
      .update(mediaFolders)
      .set(change)
      .where(eq(mediaFolders.id, id))
      .returning();
    return saved ?? null;
  }

  async remove(id: string): Promise<void> {
    await this.db.delete(mediaFolders).where(eq(mediaFolders.id, id));
  }
}
