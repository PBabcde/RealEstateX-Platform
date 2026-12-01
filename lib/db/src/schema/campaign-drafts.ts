import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { DEFAULT_TENANT_ID, tenantsTable } from "./auth";

export const CAMPAIGN_DRAFT_STATUSES = ["draft", "approved", "archived"] as const;
export type CampaignDraftStatus = (typeof CAMPAIGN_DRAFT_STATUSES)[number];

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
    title: varchar("title", { length: 180 }).notNull(),
    content: text("content").notNull(),
    status: varchar("status", { length: 16 }).notNull().default("draft"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("campaign_drafts_platform_check", sql`${table.platform} = 'realestatex'`),
    check("campaign_drafts_status_check", sql`${table.status} in ('draft', 'approved', 'archived')`),
    index("campaign_drafts_tenant_status_created_idx").on(table.tenantId, table.status, table.createdAt),
  ],
);

export type CampaignDraft = typeof campaignDraftsTable.$inferSelect;
