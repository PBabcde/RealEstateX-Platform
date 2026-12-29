import { sql } from "drizzle-orm";
import {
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
import { DEFAULT_TENANT_ID, tenantsTable } from "./auth";
import { homepageCatchTable } from "./homepage";

export const catchScanSettingsTable = pgTable(
  "catch_scan_settings",
  {
    id: varchar("id", { length: 40 }).primaryKey().default("default"),
    tenantId: uuid("tenant_id")
      .notNull()
      .default(DEFAULT_TENANT_ID)
      .references(() => tenantsTable.id, { onDelete: "cascade" }),
    enabledTargetIds: text("enabled_target_ids").array().notNull().default(sql`ARRAY[]::text[]`),
    dailyTargetCount: integer("daily_target_count").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text("updated_by"),
  },
  (table) => [check("catch_scan_settings_count_check", sql`${table.dailyTargetCount} between 1 and 7`)],
);

export const catchScanSourcesTable = pgTable(
  "catch_scan_sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .default(DEFAULT_TENANT_ID)
      .references(() => tenantsTable.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 160 }).notNull(),
    url: text("url").notNull(),
    sourceType: varchar("source_type", { length: 24 }).notNull(),
    connectorKind: varchar("connector_kind", { length: 24 }).notNull().default("manual"),
    credentialEnvName: varchar("credential_env_name", { length: 128 }),
    permissionEvidenceUrl: text("permission_evidence_url"),
    licenseTermsUrl: text("license_terms_url"),
    photoRightsStatus: varchar("photo_rights_status", { length: 12 }).notNull().default("unknown"),
    permissionConfirmedAt: timestamp("permission_confirmed_at", { withTimezone: true }),
    permissionConfirmedBy: text("permission_confirmed_by"),
    permissionRequestedAt: timestamp("permission_requested_at", { withTimezone: true }),
    permissionStatus: varchar("permission_status", { length: 24 }).notNull().default("needs_permission"),
    targetIds: text("target_ids").array().notNull().default(sql`ARRAY[]::text[]`),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    lastRunStatus: varchar("last_run_status", { length: 32 }),
    lastResultCount: integer("last_result_count"),
    lastErrorCategory: varchar("last_error_category", { length: 64 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("catch_scan_sources_tenant_url_key").on(
      table.tenantId,
      sql`lower(btrim(${table.url}))`,
    ),
    index("catch_scan_sources_tenant_permission_idx").on(table.tenantId, table.permissionStatus),
    check("catch_scan_sources_type_check", sql`${table.sourceType} in ('rss', 'api', 'open_data', 'manual')`),
    check("catch_scan_sources_connector_kind_check", sql`${table.connectorKind} in ('manual', 'rss', 'json_api', 'realworks_json')`),
    check("catch_scan_sources_credential_env_name_check", sql`${table.credentialEnvName} is null or ${table.credentialEnvName} ~ '^[A-Z_][A-Z0-9_]{0,127}$'`),
    check("catch_scan_sources_permission_check", sql`${table.permissionStatus} in ('needs_permission', 'permission_requested', 'owner_confirmed', 'open_public_data', 'revoked')`),
    check("catch_scan_sources_photo_rights_check", sql`${table.photoRightsStatus} in ('yes', 'no', 'unknown')`),
  ],
);

export const catchScanRunsTable = pgTable(
  "catch_scan_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .default(DEFAULT_TENANT_ID)
      .references(() => tenantsTable.id, { onDelete: "cascade" }),
    targetId: varchar("target_id", { length: 48 }).notNull(),
    dayKey: date("day_key", { mode: "string" }).notNull(),
    status: varchar("status", { length: 24 }).notNull(),
    sourceCount: integer("source_count").notNull().default(0),
    resultCount: integer("result_count").notNull().default(0),
    explanation: varchar("explanation", { length: 500 }).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdBy: text("created_by"),
  },
  (table) => [
    index("catch_scan_runs_tenant_target_day_idx").on(table.tenantId, table.targetId, table.dayKey),
    index("catch_scan_runs_tenant_started_idx").on(table.tenantId, table.startedAt),
    check("catch_scan_runs_status_check", sql`${table.status} in ('empty', 'skipped', 'failed')`),
  ],
);

export const catchScanSourceRunsTable = pgTable(
  "catch_scan_source_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .default(DEFAULT_TENANT_ID)
      .references(() => tenantsTable.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => catchScanRunsTable.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id").references(() => catchScanSourcesTable.id, { onDelete: "set null" }),
    sourceName: varchar("source_name", { length: 160 }).notNull(),
    sourceUrl: text("source_url").notNull(),
    targetId: varchar("target_id", { length: 48 }).notNull(),
    status: varchar("status", { length: 32 }).notNull(),
    resultCount: integer("result_count").notNull().default(0),
    errorCategory: varchar("error_category", { length: 64 }),
    durationMs: integer("duration_ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("catch_scan_source_runs_tenant_run_idx").on(table.tenantId, table.runId),
    index("catch_scan_source_runs_tenant_source_idx").on(table.tenantId, table.sourceId, table.createdAt),
    check("catch_scan_source_runs_status_check", sql`${table.status} in ('permission_needed', 'connector_unavailable', 'failed', 'empty')`),
  ],
);

export const catchScanCandidatesTable = pgTable(
  "catch_scan_candidates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .default(DEFAULT_TENANT_ID)
      .references(() => tenantsTable.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id").references(() => catchScanSourcesTable.id, { onDelete: "set null" }),
    runId: uuid("run_id").references(() => catchScanRunsTable.id, { onDelete: "set null" }),
    connectorRunId: uuid("connector_run_id"),
    catchId: uuid("catch_id").references(() => homepageCatchTable.id, { onDelete: "set null" }),
    targetId: varchar("target_id", { length: 48 }).notNull(),
    dayKey: date("day_key", { mode: "string" }).notNull(),
    sourceName: varchar("source_name", { length: 160 }).notNull(),
    sourceUrl: text("source_url").notNull(),
    sourceUrlKey: text("source_url_key").notNull(),
    externalId: varchar("external_id", { length: 240 }),
    title: varchar("title", { length: 180 }).notNull(),
    address: varchar("address", { length: 240 }),
    normalizedAddress: text("normalized_address"),
    location: varchar("location", { length: 160 }),
    askingPrice: numeric("asking_price", { precision: 15, scale: 2, mode: "number" }),
    citationExcerpt: text("citation_excerpt").notNull(),
    featureEvidence: jsonb("feature_evidence").$type<Record<string, {
      value: string;
      sourceUrl: string | null;
      citationExcerpt: string;
      sourceName?: string;
      retrievedAt?: string;
    }>>().notNull().default(sql`'{}'::jsonb`),
    enrichmentEvidence: jsonb("enrichment_evidence").$type<Record<string, {
      value: string;
      sourceName: string;
      sourceUrl: string;
      retrievedAt: string;
      citationExcerpt: string;
    }>>().notNull().default(sql`'{}'::jsonb`),
    matchScore: integer("match_score"),
    scoreCap: integer("score_cap"),
    scoreCapReason: text("score_cap_reason"),
    scoreExplanation: jsonb("score_explanation").notNull().default(sql`'[]'::jsonb`),
    scoreVersion: varchar("score_version", { length: 48 }),
    dailySelectionDayKey: date("daily_selection_day_key", { mode: "string" }),
    selectionWhy: text("selection_why"),
    riskNotes: jsonb("risk_notes").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    nextStep: text("next_step"),
    reviewStatus: varchar("review_status", { length: 24 }).notNull().default("not_selected"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: text("reviewed_by"),
    status: varchar("status", { length: 24 }).notNull().default("concept"),
    intakeType: varchar("intake_type", { length: 24 }).notNull().default("scanner"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by"),
  },
  (table) => [
    uniqueIndex("catch_scan_candidates_tenant_source_url_key").on(table.tenantId, table.sourceUrlKey),
    uniqueIndex("catch_scan_candidates_tenant_address_key").on(table.tenantId, table.normalizedAddress),
    uniqueIndex("catch_scan_candidates_source_external_id_key")
      .on(table.tenantId, table.sourceId, table.externalId)
      .where(sql`${table.externalId} is not null`),
    index("catch_scan_candidates_tenant_day_status_score_idx").on(
      table.tenantId,
      table.dayKey,
      table.status,
      table.matchScore,
    ),
    uniqueIndex("catch_scan_candidates_tenant_daily_selection_key")
      .on(table.tenantId, table.dailySelectionDayKey)
      .where(sql`${table.dailySelectionDayKey} is not null`),
    check("catch_scan_candidates_status_check", sql`${table.status} in ('concept', 'catch_draft', 'published')`),
    check("catch_scan_candidates_score_check", sql`${table.matchScore} is null or ${table.matchScore} between 0 and 100`),
    check("catch_scan_candidates_review_status_check", sql`${table.reviewStatus} in ('not_selected', 'pending_approval', 'approved', 'rejected', 'skipped')`),
    check("catch_scan_candidates_intake_type_check", sql`${table.intakeType} in ('scanner', 'own_property', 'pasted_link', 'permitted_feed')`),
  ],
);

export type CatchScanSettings = typeof catchScanSettingsTable.$inferSelect;
export type CatchScanSource = typeof catchScanSourcesTable.$inferSelect;
export type CatchScanRun = typeof catchScanRunsTable.$inferSelect;
export type CatchScanSourceRun = typeof catchScanSourceRunsTable.$inferSelect;
export type CatchScanCandidate = typeof catchScanCandidatesTable.$inferSelect;

export const catchConnectorRunsTable = pgTable(
  "catch_connector_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .default(DEFAULT_TENANT_ID)
      .references(() => tenantsTable.id, { onDelete: "cascade" }),
    runKey: varchar("run_key", { length: 100 }).notNull(),
    trigger: varchar("trigger", { length: 16 }).notNull(),
    status: varchar("status", { length: 16 }).notNull(),
    sourceCount: integer("source_count").notNull().default(0),
    candidateCount: integer("candidate_count").notNull().default(0),
    newsCount: integer("news_count").notNull().default(0),
    failureCount: integer("failure_count").notNull().default(0),
    safeSummary: varchar("safe_summary", { length: 400 }).notNull().default(""),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdBy: text("created_by"),
  },
  (table) => [
    uniqueIndex("catch_connector_runs_tenant_run_key").on(table.tenantId, table.runKey),
    index("catch_connector_runs_tenant_started_idx").on(table.tenantId, table.startedAt),
    check("catch_connector_runs_trigger_check", sql`${table.trigger} in ('pin', 'cron')`),
    check("catch_connector_runs_status_check", sql`${table.status} in ('running', 'completed', 'partial', 'empty', 'failed')`),
  ],
);

export const catchConnectorSourceRunsTable = pgTable(
  "catch_connector_source_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .default(DEFAULT_TENANT_ID)
      .references(() => tenantsTable.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => catchConnectorRunsTable.id, { onDelete: "cascade" }),
    sourceId: uuid("source_id").references(() => catchScanSourcesTable.id, { onDelete: "set null" }),
    status: varchar("status", { length: 32 }).notNull(),
    candidateCount: integer("candidate_count").notNull().default(0),
    newsCount: integer("news_count").notNull().default(0),
    errorCategory: varchar("error_category", { length: 48 }),
    durationMs: integer("duration_ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("catch_connector_source_runs_tenant_run_idx").on(table.tenantId, table.runId),
    check("catch_connector_source_runs_status_check", sql`${table.status} in ('completed', 'empty', 'permission_needed', 'credential_missing', 'connector_unavailable', 'failed')`),
  ],
);

export type CatchConnectorRun = typeof catchConnectorRunsTable.$inferSelect;
export type CatchConnectorSourceRun = typeof catchConnectorSourceRunsTable.$inferSelect;
