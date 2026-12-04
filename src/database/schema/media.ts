import {
  type AnyPgColumn,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// A folder staff make to keep the library in order. Folders can sit inside other folders.
export const mediaFolders = pgTable(
  'media_folder',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    parentId: uuid('parent_id').references((): AnyPgColumn => mediaFolders.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text('updated_by').notNull(),
  },
  (table) => [index('media_folder_parent_idx').on(table.parentId)],
);

// A photo or PDF in the media library. The site links to it by its id, so replacing the file
// changes it everywhere it is used.
export const mediaFiles = pgTable(
  'media_file',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    kind: text('kind').$type<'photo' | 'document'>().notNull(),
    // Where the current file is kept in storage; a replacement gets a new one.
    path: text('path').notNull(),
    contentType: text('content_type').notNull(),
    bytes: integer('bytes').notNull(),
    width: integer('width'),
    height: integer('height'),
    // The address it was copied from on the current site, so each file is moved only once.
    sourceUrl: text('source_url'),
    folderId: uuid('folder_id').references(() => mediaFolders.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text('updated_by').notNull(),
  },
  (table) => [
    index('media_file_name_idx').on(table.name),
    uniqueIndex('media_file_source_idx').on(table.sourceUrl),
    index('media_file_folder_idx').on(table.folderId),
  ],
);
