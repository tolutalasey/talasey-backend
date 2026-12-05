import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const ERROR_AREAS = ['shop', 'admin', 'server'] as const;
export const ERROR_STATUSES = ['new', 'fixed', 'ignored'] as const;

// One row per kind of problem. Repeats add to its count instead of making new rows.
export const errorGroups = pgTable(
  'error_group',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fingerprint: text('fingerprint').notNull(),
    area: text('area', { enum: ERROR_AREAS }).notNull(),
    title: text('title').notNull(),
    page: text('page').notNull(),
    status: text('status', { enum: ERROR_STATUSES }).notNull().default('new'),
    count: integer('count').notNull().default(1),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    fixedAt: timestamp('fixed_at', { withTimezone: true }),
    fixedBy: text('fixed_by'),
    note: text('note'),
  },
  (table) => [
    uniqueIndex('error_group_fingerprint_idx').on(table.fingerprint),
    index('error_group_status_idx').on(table.status, table.lastSeenAt),
  ],
);

// Each time someone hit a problem, on the site, in the admin or on the server.
export const clientErrors = pgTable(
  'client_error',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    groupId: uuid('group_id').references(() => errorGroups.id, { onDelete: 'cascade' }),
    area: text('area', { enum: ERROR_AREAS }).notNull(),
    page: text('page').notNull(),
    message: text('message').notNull(),
    detail: text('detail'),
    digest: text('digest'),
    requestId: text('request_id'),
    trail: text('trail'),
    staffName: text('staff_name'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('client_error_created_idx').on(table.createdAt),
    index('client_error_group_idx').on(table.groupId, table.createdAt),
    index('client_error_request_idx').on(table.requestId),
  ],
);
