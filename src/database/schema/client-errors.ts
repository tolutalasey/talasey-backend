import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

// Problems people hit on the site or in the admin, kept so staff can see what went wrong where.
export const clientErrors = pgTable(
  'client_error',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    area: text('area', { enum: ['shop', 'admin', 'server'] }).notNull(),
    page: text('page').notNull(),
    message: text('message').notNull(),
    detail: text('detail'),
    digest: text('digest'),
    staffName: text('staff_name'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('client_error_created_idx').on(table.createdAt)],
);
