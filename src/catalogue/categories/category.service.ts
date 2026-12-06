import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Database, Executor } from '../../database/client.js';
import { DATABASE } from '../../database/database.module.js';
import type { Actor } from '../../audit/audit-log.js';
import { AuditService } from '../../audit/audit.service.js';
import { CatalogueChanges } from '../catalogue-changes.service.js';
import { handleFor } from '../import/master-sheet.js';
import { CategoryRepository, type Category, type CategoryState } from './category.repository.js';

const SUBJECT = 'category';

export interface CategoryInput {
  name: string;
  parentId: string | null;
}

export interface CategoryRow extends Category {
  products: number;
  children: number;
}

export type CategoryResult =
  | { status: 'saved'; category: Category }
  | { status: 'not-found' }
  | { status: 'invalid'; problems: string[] };

@Injectable()
export class CategoryService implements OnModuleInit {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly audit: AuditService,
    private readonly changes: CatalogueChanges,
    @Inject(DATABASE) private readonly db: Database,
  ) {}

  onModuleInit() {
    this.audit.register<CategoryState>({
      subject: SUBJECT,
      permission: 'catalogue',
      current: (executor, id) => this.categories.state(id, executor),
      restore: async (executor, id, state) => {
        await this.categories.save(executor, id, state);
        await this.changes.changed();
        return [];
      },
    });
  }

  async list(): Promise<CategoryRow[]> {
    const [all, used] = await Promise.all([this.categories.all(), this.categories.counts()]);
    return all.map((category) => ({
      ...category,
      products: used.get(category.id) ?? 0,
      children: all.filter((other) => other.parentId === category.id).length,
    }));
  }

  create(input: CategoryInput, actor: Actor) {
    return this.write(randomUUID(), input, actor, null);
  }

  async update(id: string, input: CategoryInput, actor: Actor) {
    const before = await this.categories.find(id);
    if (!before) return { status: 'not-found' } as const;
    return this.write(id, input, actor, before);
  }

  // Its products are left without a category, and categories inside it move up a level.
  async remove(id: string, actor: Actor): Promise<CategoryResult> {
    const category = await this.categories.find(id);
    if (!category) return { status: 'not-found' };
    const all = await this.categories.all();
    if (all.some((other) => other.parentId === id)) {
      return {
        status: 'invalid',
        problems: [`Move or delete the categories inside ${category.name} first`],
      };
    }
    await this.db.transaction(async (tx) => {
      await this.categories.save(tx, id, null);
      await this.log(tx, actor, id, category.name, stateOf(category), null);
    });
    await this.changes.changed();
    return { status: 'saved', category };
  }

  private async write(
    id: string,
    input: CategoryInput,
    actor: Actor,
    before: Category | null,
  ): Promise<CategoryResult> {
    const name = input.name.trim();
    const all = await this.categories.all();
    const problems = problemsOf(id, name, input.parentId, all);
    if (problems.length > 0) return { status: 'invalid', problems };
    // An existing category keeps its address so links to its products keep working.
    const state: CategoryState = {
      handle: before?.handle ?? freeHandle(handleUnder(input.parentId, name, all), all),
      name,
      parentId: input.parentId,
    };
    await this.db.transaction(async (tx) => {
      await this.categories.save(tx, id, state);
      await this.log(tx, actor, id, name, before && stateOf(before), state);
    });
    await this.changes.changed();
    return { status: 'saved', category: { id, ...state } };
  }

  private log(
    executor: Executor,
    actor: Actor,
    id: string,
    label: string,
    before: CategoryState | null,
    after: CategoryState | null,
  ) {
    return this.audit.record(executor, actor, {
      subject: SUBJECT,
      subjectId: id,
      label,
      before,
      after,
    });
  }
}

const stateOf = ({ handle, name, parentId }: Category): CategoryState => ({
  handle,
  name,
  parentId,
});

function problemsOf(id: string, name: string, parentId: string | null, all: Category[]) {
  const problems: string[] = [];
  if (!name) problems.push('Give the category a name');
  const siblings = all.filter((other) => other.id !== id && other.parentId === parentId);
  if (siblings.some((other) => other.name.toLowerCase() === name.toLowerCase())) {
    problems.push(`There is already a category called ${name} there`);
  }
  if (parentId) {
    const ancestors = new Set<string>();
    let cursor: string | null = parentId;
    while (cursor && !ancestors.has(cursor)) {
      ancestors.add(cursor);
      cursor = all.find((other) => other.id === cursor)?.parentId ?? null;
    }
    if (!all.some((other) => other.id === parentId)) problems.push('That parent category is gone');
    else if (ancestors.has(id)) problems.push("A category can't sit inside itself");
  }
  return problems;
}

// Like the imported ones: a category inside another starts with its parent's address.
function handleUnder(parentId: string | null, name: string, all: Category[]) {
  const parent = all.find((category) => category.id === parentId);
  return parent ? `${parent.handle}-${handleFor(name)}` : handleFor(name);
}

function freeHandle(base: string, all: Category[]) {
  const taken = new Set(all.map((category) => category.handle));
  let handle = base || 'category';
  for (let number = 2; taken.has(handle); number++) handle = `${base}-${number}`;
  return handle;
}
