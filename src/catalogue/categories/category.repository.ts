import { Inject, Injectable } from '@nestjs/common';
import { asc, count, eq } from 'drizzle-orm';
import type { Database, Executor } from '../../database/client.js';
import { DATABASE } from '../../database/database.module.js';
import { categories, products } from '../../database/schema/index.js';

export interface CategoryState {
  handle: string;
  name: string;
  parentId: string | null;
}

export interface Category extends CategoryState {
  id: string;
}

const columns = {
  id: categories.id,
  handle: categories.handle,
  name: categories.name,
  parentId: categories.parentId,
};

@Injectable()
export class CategoryRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  all(executor: Executor = this.db): Promise<Category[]> {
    return executor.select(columns).from(categories).orderBy(asc(categories.handle));
  }

  async find(id: string, executor: Executor = this.db): Promise<Category | null> {
    const [found] = await executor.select(columns).from(categories).where(eq(categories.id, id));
    return found ?? null;
  }

  async state(id: string, executor: Executor = this.db): Promise<CategoryState | null> {
    const found = await this.find(id, executor);
    return found && { handle: found.handle, name: found.name, parentId: found.parentId };
  }

  // Products in a category and the categories inside it, keyed by category id.
  async counts(executor: Executor = this.db) {
    const used = await executor
      .select({ id: products.categoryId, total: count() })
      .from(products)
      .groupBy(products.categoryId);
    return new Map(used.flatMap(({ id, total }) => (id ? [[id, total]] : [])));
  }

  async save(executor: Executor, id: string, state: CategoryState | null) {
    if (!state) {
      await executor.delete(categories).where(eq(categories.id, id));
      return;
    }
    await executor
      .insert(categories)
      .values({ id, ...state })
      .onConflictDoUpdate({ target: categories.id, set: state });
  }
}
