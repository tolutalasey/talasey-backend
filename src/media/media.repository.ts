import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, ilike, inArray, isNull, like, or, type SQL } from 'drizzle-orm';
import type { Database } from '../database/client.js';
import { DATABASE } from '../database/database.module.js';
import { colourImages, mediaFiles, productImages, products } from '../database/schema/index.js';
import type { MediaKind } from './media-file.js';

export type MediaRow = typeof mediaFiles.$inferSelect;
export type NewMedia = typeof mediaFiles.$inferInsert;

export interface MediaQuery {
  search?: string;
  kind?: MediaKind;
  // A folder's id, null for files in no folder, or undefined for every file.
  folderId?: string | null;
}

@Injectable()
export class MediaRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  list({ search, kind, folderId }: MediaQuery): Promise<MediaRow[]> {
    const filters: SQL[] = [];
    if (search) filters.push(ilike(mediaFiles.name, `%${search.replace(/[%_\\]/g, '\\$&')}%`));
    if (kind) filters.push(eq(mediaFiles.kind, kind));
    if (folderId === null) filters.push(isNull(mediaFiles.folderId));
    else if (folderId) filters.push(eq(mediaFiles.folderId, folderId));
    return this.db
      .select()
      .from(mediaFiles)
      .where(filters.length > 0 ? and(...filters) : undefined)
      .orderBy(desc(mediaFiles.updatedAt));
  }

  async find(id: string): Promise<MediaRow | null> {
    const [row] = await this.db.select().from(mediaFiles).where(eq(mediaFiles.id, id));
    return row ?? null;
  }

  async findBySource(sourceUrl: string): Promise<MediaRow | null> {
    const [row] = await this.db
      .select()
      .from(mediaFiles)
      .where(eq(mediaFiles.sourceUrl, sourceUrl));
    return row ?? null;
  }

  async insert(row: NewMedia): Promise<MediaRow> {
    const [saved] = await this.db.insert(mediaFiles).values(row).returning();
    if (!saved) throw new Error('The file was not saved');
    return saved;
  }

  async update(id: string, change: Partial<NewMedia>): Promise<MediaRow | null> {
    const [saved] = await this.db
      .update(mediaFiles)
      .set({ ...change, updatedAt: new Date() })
      .where(eq(mediaFiles.id, id))
      .returning();
    return saved ?? null;
  }

  // Products whose photos or colour photos use an address containing this text.
  async productsUsing(text: string): Promise<{ id: string; title: string }[]> {
    const pattern = `%${text.replace(/[%_\\]/g, '\\$&')}%`;
    const [photos, colours] = await Promise.all([
      this.db
        .selectDistinct({ id: products.id, title: products.title })
        .from(productImages)
        .innerJoin(products, eq(products.id, productImages.productId))
        .where(like(productImages.url, pattern)),
      this.db
        .selectDistinct({ id: products.id, title: products.title })
        .from(colourImages)
        .innerJoin(products, eq(products.id, colourImages.productId))
        .where(or(like(colourImages.url, pattern))),
    ]);
    return [...new Map([...photos, ...colours].map((product) => [product.id, product])).values()];
  }

  async moveTo(ids: string[], folderId: string | null): Promise<number> {
    const moved = await this.db
      .update(mediaFiles)
      .set({ folderId })
      .where(inArray(mediaFiles.id, ids))
      .returning({ id: mediaFiles.id });
    return moved.length;
  }

  async remove(id: string): Promise<void> {
    await this.db.delete(mediaFiles).where(eq(mediaFiles.id, id));
  }
}
