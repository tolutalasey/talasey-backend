import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq, ilike, inArray, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import { APP_CONFIG } from '../config/config.module.js';
import type { AppConfig } from '../config/config.schema.js';
import type { Database } from '../database/client.js';
import { DATABASE } from '../database/database.module.js';
import { clientErrors, errorGroups, type ERROR_STATUSES } from '../database/schema/index.js';
import { MAILER, type Mailer } from '../mail/mailer.js';
import { fingerprintOf, placeOf, scrub, withoutIds } from './scrub.js';

export type ErrorArea = 'shop' | 'admin' | 'server';
export type ErrorStatus = (typeof ERROR_STATUSES)[number];
export type ErrorHit = typeof clientErrors.$inferSelect;
export type ErrorGroup = typeof errorGroups.$inferSelect & { people: number };

export interface NewHit {
  area: ErrorArea;
  page: string;
  message: string;
  detail?: string | null;
  digest?: string | null;
  requestId?: string | null;
  trail?: string | null;
  staffName?: string | null;
  userAgent?: string | null;
}

export interface GroupFilter {
  status?: ErrorStatus;
  area?: ErrorArea;
  search?: string;
}

const PER_MINUTE = 30;
const KEEP_DAYS = 90;
const ALERT_GAP_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const escapeLike = (text: string) => text.replace(/[%_\\]/g, '\\$&');

@Injectable()
export class ClientErrorsService {
  private readonly logger = new Logger(ClientErrorsService.name);
  private readonly recent = new Map<string, number[]>();
  private lastAlertAt = 0;
  private held: string[] = [];
  private grouped = false;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // One visitor can't fill the log: past 30 a minute from the same address, the rest are dropped.
  allowed(sender: string, now = Date.now()): boolean {
    const times = (this.recent.get(sender) ?? []).filter((at) => now - at < 60_000);
    if (times.length >= PER_MINUTE) return false;
    this.recent.set(sender, [...times, now]);
    return true;
  }

  // Never throws: failing to log a problem must not become a second problem.
  async record(hit: NewHit): Promise<void> {
    try {
      const clean = this.cleaned(hit);
      const { group, alert } = await this.groupFor(clean);
      await this.db.insert(clientErrors).values({ ...clean, groupId: group.id });
      if (alert) await this.alert(group.title, group.area, group.page);
      if (Math.random() < 0.02) await this.prune();
    } catch (error) {
      this.logger.error(
        `Couldn't log a problem: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  async groups(filter: GroupFilter = {}, limit = 200): Promise<ErrorGroup[]> {
    await this.groupOldHits();
    const where: SQL[] = [];
    if (filter.status) where.push(eq(errorGroups.status, filter.status));
    if (filter.area) where.push(eq(errorGroups.area, filter.area));
    const search = filter.search?.trim();
    if (search) {
      const like = `%${escapeLike(search)}%`;
      const reference = `${escapeLike(search.toLowerCase())}%`;
      const matches = or(
        ilike(errorGroups.title, like),
        ilike(errorGroups.page, like),
        sql`exists (select 1 from ${clientErrors} where ${clientErrors.groupId} = ${errorGroups.id} and ${clientErrors.requestId} like ${reference})`,
      );
      if (matches) where.push(matches);
    }
    return this.db
      .select({
        ...this.groupColumns(),
        people:
          sql<number>`(select count(distinct coalesce(${clientErrors.staffName}, ${clientErrors.userAgent}, ${clientErrors.id}::text)) from ${clientErrors} where ${clientErrors.groupId} = ${errorGroups.id})`.mapWith(
            Number,
          ),
      })
      .from(errorGroups)
      .where(where.length ? and(...where) : undefined)
      .orderBy(desc(errorGroups.lastSeenAt))
      .limit(limit);
  }

  async group(id: string): Promise<ErrorGroup | null> {
    const [found] = await this.db
      .select({ ...this.groupColumns(), people: this.peopleCount() })
      .from(errorGroups)
      .where(eq(errorGroups.id, id));
    return found ?? null;
  }

  hits(groupId: string, limit = 50): Promise<ErrorHit[]> {
    return this.db
      .select()
      .from(clientErrors)
      .where(eq(clientErrors.groupId, groupId))
      .orderBy(desc(clientErrors.createdAt))
      .limit(limit);
  }

  async setStatus(id: string, status: ErrorStatus, staffName: string, note?: string) {
    const [group] = await this.db
      .update(errorGroups)
      .set({
        status,
        fixedAt: status === 'new' ? null : new Date(),
        fixedBy: status === 'new' ? null : staffName,
        note: note?.trim() || null,
      })
      .where(eq(errorGroups.id, id))
      .returning({ id: errorGroups.id });
    return group ?? null;
  }

  async newCount(): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)`.mapWith(Number) })
      .from(errorGroups)
      .where(eq(errorGroups.status, 'new'));
    return row?.count ?? 0;
  }

  private cleaned(hit: NewHit) {
    return {
      area: hit.area,
      page: scrub(hit.page, 500),
      message: scrub(withoutIds(hit.message)),
      detail: hit.detail ? scrub(hit.detail, 8000) : null,
      digest: hit.digest?.slice(0, 200) ?? null,
      requestId: hit.requestId?.slice(0, 64) ?? null,
      trail: hit.trail ? scrub(hit.trail, 4000) : null,
      staffName: hit.staffName ?? null,
      userAgent: hit.userAgent?.slice(0, 300) ?? null,
    };
  }

  // Finds this problem's group or starts one. A group marked fixed opens again when it comes back.
  private groupFor(hit: { area: ErrorArea; page: string; message: string }, at = new Date()) {
    const fingerprint = fingerprintOf(hit.area, hit.message, hit.page);
    return this.db.transaction(async (tx) => {
      const [found] = await tx
        .select()
        .from(errorGroups)
        .where(eq(errorGroups.fingerprint, fingerprint))
        .for('update');
      if (!found) {
        const [created] = await tx
          .insert(errorGroups)
          .values({
            fingerprint,
            area: hit.area,
            title: (hit.message.split('\n')[0] ?? hit.message).slice(0, 200),
            page: placeOf(hit.page) || '/',
            firstSeenAt: at,
            lastSeenAt: at,
          })
          .onConflictDoUpdate({
            target: errorGroups.fingerprint,
            set: { count: sql`${errorGroups.count} + 1`, lastSeenAt: at },
          })
          .returning();
        if (!created) throw new Error('The problem could not be grouped');
        return { group: created, alert: created.count === 1 };
      }
      const reopened = found.status === 'fixed';
      const [updated] = await tx
        .update(errorGroups)
        .set({
          count: sql`${errorGroups.count} + 1`,
          firstSeenAt: sql`least(${errorGroups.firstSeenAt}, ${at})`,
          lastSeenAt: sql`greatest(${errorGroups.lastSeenAt}, ${at})`,
          ...(reopened && { status: 'new' as const, fixedAt: null, fixedBy: null }),
        })
        .where(eq(errorGroups.id, found.id))
        .returning();
      return { group: updated ?? found, alert: reopened };
    });
  }

  // At most one email every ten minutes. Anything new in between goes in the next one.
  private async alert(title: string, area: ErrorArea, page: string) {
    const to = this.config.ERRORS_TO;
    if (!to) return;
    this.held.push(`${area} · ${page} · ${title}`);
    if (Date.now() - this.lastAlertAt < ALERT_GAP_MS) return;
    const lines = this.held;
    this.held = [];
    this.lastAlertAt = Date.now();
    await this.mailer.send({
      to,
      subject:
        lines.length === 1
          ? `New problem on the site: ${title}`
          : `${lines.length} new problems on the site`,
      body: `${lines.join('\n')}\n\nSee them in the admin under Error log: ${this.config.WEB_URL}/admin/errors/`,
    });
  }

  // Problems logged before grouping existed are put into groups the first time the log is read.
  private async groupOldHits() {
    if (this.grouped) return;
    this.grouped = true;
    const loose = await this.db
      .select()
      .from(clientErrors)
      .where(isNull(clientErrors.groupId))
      .limit(5000);
    for (const hit of loose) {
      const { group } = await this.groupFor(hit, hit.createdAt);
      await this.db
        .update(clientErrors)
        .set({ groupId: group.id })
        .where(eq(clientErrors.id, hit.id));
    }
  }

  private async prune() {
    const before = new Date(Date.now() - KEEP_DAYS * DAY_MS);
    await this.db.delete(clientErrors).where(lt(clientErrors.createdAt, before));
    await this.db
      .delete(errorGroups)
      .where(
        and(inArray(errorGroups.status, ['fixed', 'ignored']), lt(errorGroups.lastSeenAt, before)),
      );
  }

  private peopleCount() {
    return sql<number>`(select count(distinct coalesce(hit.staff_name, hit.user_agent, hit.id::text)) from client_error hit where hit.group_id = ${errorGroups.id})`.mapWith(
      Number,
    );
  }

  private groupColumns() {
    const {
      id,
      fingerprint,
      area,
      title,
      page,
      status,
      count,
      firstSeenAt,
      lastSeenAt,
      fixedAt,
      fixedBy,
      note,
    } = errorGroups;
    return {
      id,
      fingerprint,
      area,
      title,
      page,
      status,
      count,
      firstSeenAt,
      lastSeenAt,
      fixedAt,
      fixedBy,
      note,
    };
  }
}
