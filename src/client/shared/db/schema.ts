import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const workspaceItems = sqliteTable(
  'workspace_items',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [index('idx_workspace_items_updated').on(table.pinned, table.updatedAt)],
);

export const appMeta = sqliteTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export type WorkspaceItemRow = typeof workspaceItems.$inferSelect;
export type NewWorkspaceItemRow = typeof workspaceItems.$inferInsert;
