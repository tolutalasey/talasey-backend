import { Inject, Injectable } from '@nestjs/common';
import { desc, eq, lt } from 'drizzle-orm';
import type { Database } from '../database/client.js';
import { DATABASE } from '../database/database.module.js';
import { clientErrors } from '../database/schema/index.js';

export type ErrorArea = 'shop' | 'admin' | 'server';
export type ErrorRow = typeof clientErrors.$inferSelect;
export type NewError = typeof clientErrors.$inferInsert;

const PER_MINUTE = 30;
const KEEP_DAYS = 90;

@Injectable()
export class ClientErrorsService {
  private readonly recent = new Map<string, number[]>();

  constructor(@Inject(DATABASE) private readonly db: Database) {}

  // One visitor can't fill the log: past 30 a minute from the same address, the rest are dropped.
  allowed(sender: string, now = Date.now()): boolean {
    const times = (this.recent.get(sender) ?? []).filter((at) => now - at < 60_000);
    if (times.length >= PER_MINUTE) return false;
    this.recent.set(sender, [...times, now]);
    return true;
  }

  async record(error: NewError) {
    await this.db.insert(clientErrors).values(error);
    if (Math.random() < 0.02) {
      const before = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000);
      await this.db.delete(clientErrors).where(lt(clientErrors.createdAt, before));
    }
  }

  list(area?: ErrorArea, limit = 200): Promise<ErrorRow[]> {
    return this.db
      .select()
      .from(clientErrors)
      .where(area ? eq(clientErrors.area, area) : undefined)
      .orderBy(desc(clientErrors.createdAt))
      .limit(limit);
  }
}
