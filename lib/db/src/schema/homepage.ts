import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const homepageCatchTable = pgTable(
  "homepage_catch_of_the_day",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: varchar("title", { length: 180 }).notNull(),
    address: varchar("address", { length: 240 }).notNull().default(""),
    summary: varchar("summary", { length: 1200 }).notNull(),
    location: varchar("location", { length: 160 }).notNull(),
    searchRing: varchar("search_ring", { length: 12 }),
    ring3Region: varchar("ring3_region", { length: 16 }),
    featureEvidence: jsonb("feature_evidence").$type<Record<string, {
      value: string;
      sourceUrl: string | null;
      citationExcerpt: string;
      sourceName?: string;
      retrievedAt?: string;
    }>>().notNull().default(sql`'{}'::jsonb`),
    propertyType: varchar("property_type", { length: 100 }),
    transformationPotential: varchar("transformation_potential", { length: 500 }),
    observedAt: date("observed_at", { mode: "string" }),
    remainderUse: varchar("remainder_use", { length: 16 }),
    askingPrice: numeric("asking_price", { precision: 15, scale: 2, mode: "number" }),
    grossYieldPercent: numeric("gross_yield_percent", { precision: 6, scale: 2, mode: "number" }),
    energyLabel: varchar("energy_label", { length: 10 }),
    offeringType: varchar("offering_type", { length: 12 }),
    floorAreaSqm: numeric("floor_area_sqm", { precision: 10, scale: 2, mode: "number" }),
    unitCount: integer("unit_count"),
    ownerUseAreaSqm: numeric("owner_use_area_sqm", { precision: 10, scale: 2, mode: "number" }),
    monthlyRent: numeric("monthly_rent", { precision: 12, scale: 2, mode: "number" }),
    wwsPoints: integer("wws_points"),
    permitStatus: varchar("permit_status", { length: 16 }),
    renovationCost: numeric("renovation_cost", { precision: 15, scale: 2, mode: "number" }),
    monumentStatus: varchar("monument_status", { length: 8 }),
    vacancyStatus: varchar("vacancy_status", { length: 8 }),
    availabilityTiming: varchar("availability_timing", { length: 40 }),
    sourceLabel: varchar("source_label", { length: 120 }),
    sourceUrl: text("source_url"),
    detailUrl: text("detail_url"),
    isActive: boolean("is_active").notNull().default(false),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by"),
  },
  (table) => [
    index("homepage_catch_active_updated_idx").on(table.isActive, table.updatedAt),
    index("homepage_catch_ring_active_updated_idx").on(table.searchRing, table.isActive, table.updatedAt),
    check("homepage_catch_search_ring_check", sql`${table.searchRing} is null or ${table.searchRing} in ('ring1', 'ring2', 'ring3')`),
    check("homepage_catch_ring3_region_check", sql`${table.ring3Region} is null or ${table.ring3Region} in ('vlaanderen', 'spain', 'portugal', 'panama')`),
    check("homepage_catch_ring3_pair_check", sql`${table.ring3Region} is null or ${table.searchRing} is not distinct from 'ring3'`),
    check("homepage_catch_price_check", sql`${table.askingPrice} is null or ${table.askingPrice} >= 0`),
    check("homepage_catch_yield_check", sql`${table.grossYieldPercent} is null or ${table.grossYieldPercent} between 0 and 100`),
    check("homepage_catch_offering_type_check", sql`${table.offeringType} is null or ${table.offeringType} in ('koop', 'huur')`),
    check("homepage_catch_remainder_use_check", sql`${table.remainderUse} is null or ${table.remainderUse} in ('rent', 'sell', 'rent_or_sell')`),
    check("homepage_catch_area_check", sql`${table.floorAreaSqm} is null or ${table.floorAreaSqm} >= 0`),
    check("homepage_catch_units_check", sql`${table.unitCount} is null or ${table.unitCount} >= 0`),
    check("homepage_catch_owner_area_check", sql`${table.ownerUseAreaSqm} is null or ${table.ownerUseAreaSqm} >= 0`),
    check("homepage_catch_rent_check", sql`${table.monthlyRent} is null or ${table.monthlyRent} >= 0`),
    check("homepage_catch_wws_check", sql`${table.wwsPoints} is null or ${table.wwsPoints} >= 0`),
    check("homepage_catch_permit_status_check", sql`${table.permitStatus} is null or ${table.permitStatus} in ('not_checked', 'checked', 'not_required', 'blocked')`),
    check("homepage_catch_renovation_cost_check", sql`${table.renovationCost} is null or ${table.renovationCost} >= 0`),
    check("homepage_catch_monument_check", sql`${table.monumentStatus} is null or ${table.monumentStatus} in ('yes', 'no')`),
    check("homepage_catch_vacancy_check", sql`${table.vacancyStatus} is null or ${table.vacancyStatus} in ('yes', 'no')`),
    check("homepage_catch_timing_check", sql`${table.availabilityTiming} is null or ${table.availabilityTiming} in ('0-3 maanden', '3-6 maanden', '6-12 maanden', 'flexibel')`),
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
    sourceId: uuid("source_id"),
    sourceExternalId: varchar("source_external_id", { length: 240 }),
    sourceTopic: varchar("source_topic", { length: 32 }),
    whyRelevant: text("why_relevant"),
    actionLabel: varchar("action_label", { length: 120 }),
    isAutomated: boolean("is_automated").notNull().default(false),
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
    uniqueIndex("newsfeed_posts_source_external_id_key")
      .on(table.sourceId, table.sourceExternalId)
      .where(sql`${table.sourceId} is not null and ${table.sourceExternalId} is not null`),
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
