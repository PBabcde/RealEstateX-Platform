import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { DEFAULT_TENANT_ID, tenantsTable } from "./auth";

export const CAMPAIGN_DRAFT_STATUSES = ["draft", "approved", "archived"] as const;
export type CampaignDraftStatus = (typeof CAMPAIGN_DRAFT_STATUSES)[number];
export const CAMPAIGN_TARGET_TYPES = ["newsfeed", "catch_of_the_day", "network_intro"] as const;
export type CampaignTargetType = (typeof CAMPAIGN_TARGET_TYPES)[number];
export const CAMPAIGN_FOCUS_CIRCLES = [
  "concept_opportunities",
  "flitsen",
  "splitsen",
  "transformeren",
  "verhuur_verbouwing",
] as const;
export type CampaignFocusCircle = (typeof CAMPAIGN_FOCUS_CIRCLES)[number];
export const CAMPAIGN_LANGUAGES = ["nl", "en"] as const;
export type CampaignLanguage = (typeof CAMPAIGN_LANGUAGES)[number];

export const campaignDraftsTable = pgTable(
  "campaign_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .default(DEFAULT_TENANT_ID)
      .references(() => tenantsTable.id, { onDelete: "cascade" }),
    platform: varchar("platform", { length: 32 }).notNull().default("realestatex"),
    targetSegment: varchar("target_segment", { length: 80 }).notNull(),
    channel: varchar("channel", { length: 40 }).notNull(),
    targetType: varchar("target_type", { length: 32 }).notNull().default("network_intro"),
    focusCircle: varchar("focus_circle", { length: 40 }).notNull().default("concept_opportunities"),
    language: varchar("language", { length: 2 }).notNull().default("nl"),
    title: varchar("title", { length: 180 }).notNull(),
    summary: text("summary"),
    content: text("content").notNull(),
    status: varchar("status", { length: 16 }).notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("campaign_drafts_platform_check", sql`${table.platform} = 'realestatex'`),
    check("campaign_drafts_status_check", sql`${table.status} in ('draft', 'approved', 'archived')`),
    check("campaign_drafts_target_type_check", sql`${table.targetType} in ('newsfeed', 'catch_of_the_day', 'network_intro')`),
    check("campaign_drafts_focus_circle_check", sql`${table.focusCircle} in ('concept_opportunities', 'flitsen', 'splitsen', 'transformeren', 'verhuur_verbouwing')`),
    check("campaign_drafts_language_check", sql`${table.language} in ('nl', 'en')`),
    index("campaign_drafts_tenant_status_created_idx").on(table.tenantId, table.status, table.createdAt),
  ],
);

export type CampaignDraft = typeof campaignDraftsTable.$inferSelect;
