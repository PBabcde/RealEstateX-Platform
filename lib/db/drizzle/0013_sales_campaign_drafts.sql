-- Keep Sales Engine data on the existing leads table and add tenant-scoped manual campaign drafts.
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "segment" varchar(80);
UPDATE "leads"
SET "segment" = COALESCE(
  NULLIF(btrim("segment"), ''),
  NULLIF(btrim("role_segment"), ''),
  NULLIF(btrim("metadata" ->> 'userType'), ''),
  'general'
)
WHERE "segment" IS NULL OR btrim("segment") = '';
ALTER TABLE "leads" ALTER COLUMN "segment" SET DEFAULT 'general';
ALTER TABLE "leads" ALTER COLUMN "segment" SET NOT NULL;

ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "platform" varchar(32) NOT NULL DEFAULT 'realestatex';
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "notes" text;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leads_platform_check') THEN
    ALTER TABLE "leads"
      ADD CONSTRAINT "leads_platform_check" CHECK ("platform" = 'realestatex');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "campaign_drafts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'
    REFERENCES "tenants" ("id") ON DELETE CASCADE,
  "platform" varchar(32) NOT NULL DEFAULT 'realestatex',
  "target_segment" varchar(80) NOT NULL,
  "channel" varchar(40) NOT NULL,
  "title" varchar(180) NOT NULL,
  "content" text NOT NULL,
  "status" varchar(16) NOT NULL DEFAULT 'draft',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "campaign_drafts_platform_check" CHECK ("platform" = 'realestatex'),
  CONSTRAINT "campaign_drafts_status_check" CHECK ("status" IN ('draft', 'approved', 'archived'))
);
CREATE INDEX IF NOT EXISTS "campaign_drafts_tenant_status_created_idx"
  ON "campaign_drafts" ("tenant_id", "status", "created_at");
