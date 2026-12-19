import type { Pool } from "pg";

const STARTUP_TABLE_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "tenants" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "name" varchar(255) NOT NULL,
    "is_personal" boolean NOT NULL DEFAULT true,
    "created_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `INSERT INTO "tenants" ("id", "name", "is_personal")
   VALUES ('00000000-0000-0000-0000-000000000001', 'RealEstateX', true)
   ON CONFLICT ("id") DO NOTHING`,
  `CREATE TABLE IF NOT EXISTS "leads" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'
      REFERENCES "tenants" ("id") ON DELETE CASCADE,
    "name" varchar(200) NOT NULL,
    "email" varchar(254),
    "phone" varchar(40),
    "company" varchar(200),
    "role_segment" varchar(80),
    "segment" varchar(80) NOT NULL DEFAULT 'general',
    "platform" varchar(32) NOT NULL DEFAULT 'realestatex',
    "notes" text,
    "source_form" varchar(80),
    "message" text,
    "status" text NOT NULL DEFAULT 'new',
    "lead_score" integer NOT NULL DEFAULT 0,
    "consent" boolean NOT NULL,
    "consent_version" varchar(80) NOT NULL,
    "consented_at" timestamptz NOT NULL,
    "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT "leads_status_check" CHECK ("status" IN ('new', 'contacted', 'qualified', 'won', 'lost')),
    CONSTRAINT "leads_score_check" CHECK ("lead_score" BETWEEN 0 AND 100),
    CONSTRAINT "leads_consent_check" CHECK ("consent" = true),
    CONSTRAINT "leads_platform_check" CHECK ("platform" = 'realestatex')
  )`,
  `ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "role_segment" varchar(80)`,
  `ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "segment" varchar(80)`,
  `ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "platform" varchar(32) DEFAULT 'realestatex'`,
  `ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "notes" text`,
  `ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "source_form" varchar(80)`,
  `ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "message" text`,
  `UPDATE "leads"
   SET "segment" = COALESCE(
     NULLIF(btrim("segment"), ''),
     NULLIF(btrim("role_segment"), ''),
     NULLIF("metadata" ->> 'userType', ''),
     'general'
   )
   WHERE "segment" IS NULL OR btrim("segment") = ''`,
  `ALTER TABLE "leads" ALTER COLUMN "segment" SET DEFAULT 'general'`,
  `ALTER TABLE "leads" ALTER COLUMN "segment" SET NOT NULL`,
  `ALTER TABLE "leads" ALTER COLUMN "platform" SET DEFAULT 'realestatex'`,
  `ALTER TABLE "leads" ALTER COLUMN "platform" SET NOT NULL`,
  `ALTER TABLE "leads" ALTER COLUMN "email" DROP NOT NULL`,
  `CREATE INDEX IF NOT EXISTS "leads_tenant_status_idx"
   ON "leads" ("tenant_id", "status", "created_at")`,
  `CREATE INDEX IF NOT EXISTS "leads_tenant_email_idx"
   ON "leads" ("tenant_id", "email")`,
  `CREATE TABLE IF NOT EXISTS "homepage_catch_of_the_day" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "title" varchar(180) NOT NULL,
    "summary" varchar(1200) NOT NULL,
    "location" varchar(160) NOT NULL,
    "property_type" varchar(100),
    "asking_price" numeric(15, 2),
    "gross_yield_percent" numeric(6, 2),
    "energy_label" varchar(10),
    "detail_url" text,
    "is_active" boolean NOT NULL DEFAULT false,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    "created_by" text,
    CONSTRAINT "homepage_catch_price_check" CHECK ("asking_price" IS NULL OR "asking_price" >= 0),
    CONSTRAINT "homepage_catch_yield_check" CHECK ("gross_yield_percent" IS NULL OR "gross_yield_percent" BETWEEN 0 AND 100)
  )`,
  `CREATE INDEX IF NOT EXISTS "homepage_catch_active_updated_idx"
   ON "homepage_catch_of_the_day" ("is_active", "updated_at")`,
  `CREATE TABLE IF NOT EXISTS "newsfeed_posts" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "title" varchar(180) NOT NULL,
    "summary" varchar(1200) NOT NULL,
    "content" text NOT NULL,
    "source_label" varchar(120),
    "source_url" text,
    "is_published" boolean NOT NULL DEFAULT false,
    "published_at" timestamptz,
    "archived_at" timestamptz,
    "restored_at" timestamptz,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    "created_by" text
  )`,
  `ALTER TABLE "newsfeed_posts" ADD COLUMN IF NOT EXISTS "archived_at" timestamptz`,
  `ALTER TABLE "newsfeed_posts" ADD COLUMN IF NOT EXISTS "restored_at" timestamptz`,
  `CREATE INDEX IF NOT EXISTS "newsfeed_posts_publication_idx"
   ON "newsfeed_posts" ("is_published", "published_at")`,
  `CREATE TABLE IF NOT EXISTS "community_posts" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "author_name" varchar(80) NOT NULL,
    "message" varchar(1200) NOT NULL,
    "status" varchar(16) NOT NULL DEFAULT 'published',
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT "community_posts_status_check" CHECK ("status" IN ('published', 'hidden'))
  )`,
  `CREATE INDEX IF NOT EXISTS "community_posts_status_created_idx"
   ON "community_posts" ("status", "created_at")`,
  `CREATE TABLE IF NOT EXISTS "business_settings" (
    "id" varchar(40) PRIMARY KEY DEFAULT 'manual-invoice',
    "iban" varchar(34),
    "show_iban_on_manual_invoices" boolean NOT NULL DEFAULT false,
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    "updated_by" text
  )`,
  `CREATE TABLE IF NOT EXISTS "campaign_drafts" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'
      REFERENCES "tenants" ("id") ON DELETE CASCADE,
    "platform" varchar(32) NOT NULL DEFAULT 'realestatex',
    "target_segment" varchar(80) NOT NULL,
    "channel" varchar(40) NOT NULL,
    "target_type" varchar(32) NOT NULL DEFAULT 'network_intro',
    "focus_circle" varchar(40) NOT NULL DEFAULT 'concept_opportunities',
    "language" varchar(2) NOT NULL DEFAULT 'nl',
    "title" varchar(180) NOT NULL,
    "summary" text,
    "content" text NOT NULL,
    "status" varchar(16) NOT NULL DEFAULT 'draft',
    "created_at" timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT "campaign_drafts_platform_check" CHECK ("platform" = 'realestatex'),
    CONSTRAINT "campaign_drafts_status_check" CHECK ("status" IN ('draft', 'approved', 'archived')),
    CONSTRAINT "campaign_drafts_target_type_check" CHECK ("target_type" IN ('newsfeed', 'catch_of_the_day', 'network_intro')),
    CONSTRAINT "campaign_drafts_focus_circle_check" CHECK ("focus_circle" IN ('concept_opportunities', 'flitsen', 'splitsen', 'transformeren', 'verhuur_verbouwing')),
    CONSTRAINT "campaign_drafts_language_check" CHECK ("language" IN ('nl', 'en'))
  )`,
  `ALTER TABLE "campaign_drafts"
   ADD COLUMN IF NOT EXISTS "target_type" varchar(32) NOT NULL DEFAULT 'network_intro',
   ADD COLUMN IF NOT EXISTS "focus_circle" varchar(40) NOT NULL DEFAULT 'concept_opportunities',
   ADD COLUMN IF NOT EXISTS "language" varchar(2) NOT NULL DEFAULT 'nl',
   ADD COLUMN IF NOT EXISTS "summary" text`,
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conname = 'campaign_drafts_target_type_check'
         AND conrelid = 'campaign_drafts'::regclass
     ) THEN
       ALTER TABLE "campaign_drafts"
         ADD CONSTRAINT "campaign_drafts_target_type_check"
         CHECK ("target_type" IN ('newsfeed', 'catch_of_the_day', 'network_intro'));
     END IF;
     IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conname = 'campaign_drafts_focus_circle_check'
         AND conrelid = 'campaign_drafts'::regclass
     ) THEN
       ALTER TABLE "campaign_drafts"
         ADD CONSTRAINT "campaign_drafts_focus_circle_check"
         CHECK ("focus_circle" IN ('concept_opportunities', 'flitsen', 'splitsen', 'transformeren', 'verhuur_verbouwing'));
     END IF;
     IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conname = 'campaign_drafts_language_check'
         AND conrelid = 'campaign_drafts'::regclass
     ) THEN
       ALTER TABLE "campaign_drafts"
         ADD CONSTRAINT "campaign_drafts_language_check"
         CHECK ("language" IN ('nl', 'en'));
     END IF;
   END;
   $$`,
  `CREATE INDEX IF NOT EXISTS "campaign_drafts_tenant_status_created_idx"
   ON "campaign_drafts" ("tenant_id", "status", "created_at")`,
  `CREATE TABLE IF NOT EXISTS "traffic_events" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'
      REFERENCES "tenants" ("id") ON DELETE CASCADE,
    "session_id" varchar(64) NOT NULL,
    "page_url" varchar(300) NOT NULL,
    "referrer" varchar(300),
    "user_agent" varchar(300),
    "ip_hash" varchar(64),
    "event_type" varchar(40) NOT NULL,
    "timestamp" timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS "traffic_events_tenant_time_idx"
   ON "traffic_events" ("tenant_id", "timestamp")`,
  `CREATE INDEX IF NOT EXISTS "traffic_events_tenant_session_idx"
   ON "traffic_events" ("tenant_id", "session_id", "timestamp")`,
  `ALTER TABLE IF EXISTS "traffic_events"
   ADD COLUMN IF NOT EXISTS "platform" varchar(32)`,
] as const;

export async function initializeStartupTables(
  databasePool: Pick<Pool, "connect"> | undefined,
): Promise<void> {
  if (!databasePool) return;

  const client = await databasePool.connect();
  let transactionStarted = false;
  try {
    await client.query("BEGIN");
    transactionStarted = true;
    await client.query("SELECT pg_advisory_xact_lock(hashtext('realestatex.startup-tables'))");
    for (const statement of STARTUP_TABLE_STATEMENTS) {
      await client.query(statement);
    }
    await client.query("COMMIT");
    transactionStarted = false;
  } catch (error) {
    if (transactionStarted) {
      await client.query("ROLLBACK").catch(() => undefined);
    }
    throw error;
  } finally {
    client.release();
  }
}
