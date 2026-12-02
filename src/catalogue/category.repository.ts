import { Inject, Injectable } from '@nestjs/common';
import { asc } from 'drizzle-orm';
import type { Database } from '../database/client.js';
import { DATABASE } from '../database/database.module.js';
import { categories } from '../database/schema/index.js';

@Injectable()
export class CategoryRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  all() {
    return this.db
      .select({
        id: categories.id,
        handle: categories.handle,
        name: categories.name,
        parentId: categories.parentId,
      })
      .from(categories)
      .orderBy(asc(categories.handle));
  }
}
