import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const homepageCatchTable = pgTable(
  "homepage_catch_of_the_day",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: varchar("title", { length: 180 }).notNull(),
    summary: varchar("summary", { length: 1200 }).notNull(),
    location: varchar("location", { length: 160 }).notNull(),
    propertyType: varchar("property_type", { length: 100 }),
    askingPrice: numeric("asking_price", { precision: 15, scale: 2, mode: "number" }),
    grossYieldPercent: numeric("gross_yield_percent", { precision: 6, scale: 2, mode: "number" }),
    energyLabel: varchar("energy_label", { length: 10 }),
    detailUrl: text("detail_url"),
    isActive: boolean("is_active").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by"),
  },
  (table) => [
    index("homepage_catch_active_updated_idx").on(table.isActive, table.updatedAt),
    check("homepage_catch_price_check", sql`${table.askingPrice} is null or ${table.askingPrice} >= 0`),
    check("homepage_catch_yield_check", sql`${table.grossYieldPercent} is null or ${table.grossYieldPercent} between 0 and 100`),
  ],
);

export const newsfeedPostsTable = pgTable(
  "newsfeed_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: varchar("title", { length: 180 }).notNull(),
    summary: varchar("summary", { length: 1200 }).notNull(),
    content: text("content").notNull(),
    sourceLabel: varchar("source_label", { length: 120 }),
    sourceUrl: text("source_url"),
    isPublished: boolean("is_published").notNull().default(false),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    restoredAt: timestamp("restored_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by"),
  },
  (table) => [
    index("newsfeed_posts_publication_idx").on(table.isPublished, table.publishedAt),
  ],
);

export const communityPostsTable = pgTable(
  "community_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    authorName: varchar("author_name", { length: 80 }).notNull(),
    message: varchar("message", { length: 1200 }).notNull(),
    status: varchar("status", { length: 16 }).notNull().default("published"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("community_posts_status_created_idx").on(table.status, table.createdAt),
    check("community_posts_status_check", sql`${table.status} in ('published', 'hidden')`),
  ],
);

export const businessSettingsTable = pgTable("business_settings", {
  id: varchar("id", { length: 40 }).primaryKey().default("manual-invoice"),
  iban: varchar("iban", { length: 34 }),
  showIbanOnManualInvoices: boolean("show_iban_on_manual_invoices").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: text("updated_by"),
});

export type HomepageCatch = typeof homepageCatchTable.$inferSelect;
export type NewsfeedPost = typeof newsfeedPostsTable.$inferSelect;
export type CommunityPost = typeof communityPostsTable.$inferSelect;
export type BusinessSettings = typeof businessSettingsTable.$inferSelect;
