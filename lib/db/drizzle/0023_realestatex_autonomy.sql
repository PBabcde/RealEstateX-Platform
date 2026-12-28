ALTER TABLE "catch_scan_sources"
  ADD COLUMN IF NOT EXISTS "permission_requested_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "license_terms_url" text,
  ADD COLUMN IF NOT EXISTS "photo_rights_status" varchar(12) NOT NULL DEFAULT 'unknown';
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'catch_scan_sources_permission_check'
      AND conrelid = 'catch_scan_sources'::regclass
      AND position('permission_requested' IN pg_get_constraintdef(oid)) = 0
  ) THEN
    ALTER TABLE "catch_scan_sources" DROP CONSTRAINT "catch_scan_sources_permission_check";
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'catch_scan_sources_permission_check'
      AND conrelid = 'catch_scan_sources'::regclass
  ) THEN
    ALTER TABLE "catch_scan_sources"
      ADD CONSTRAINT "catch_scan_sources_permission_check"
      CHECK ("permission_status" IN ('needs_permission', 'permission_requested', 'owner_confirmed', 'revoked')) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'catch_scan_sources_photo_rights_check'
      AND conrelid = 'catch_scan_sources'::regclass
  ) THEN
    ALTER TABLE "catch_scan_sources"
      ADD CONSTRAINT "catch_scan_sources_photo_rights_check"
      CHECK ("photo_rights_status" IN ('yes', 'no', 'unknown')) NOT VALID;
  END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE "catch_scan_candidates"
  ADD COLUMN IF NOT EXISTS "score_cap" integer,
  ADD COLUMN IF NOT EXISTS "score_cap_reason" text,
  ADD COLUMN IF NOT EXISTS "score_version" varchar(48),
  ADD COLUMN IF NOT EXISTS "daily_selection_day_key" date,
  ADD COLUMN IF NOT EXISTS "selection_why" text,
  ADD COLUMN IF NOT EXISTS "risk_notes" jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS "next_step" text,
  ADD COLUMN IF NOT EXISTS "review_status" varchar(24) NOT NULL DEFAULT 'not_selected',
  ADD COLUMN IF NOT EXISTS "reviewed_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "reviewed_by" text;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'catch_scan_candidates_status_check'
      AND conrelid = 'catch_scan_candidates'::regclass
      AND position('published' IN pg_get_constraintdef(oid)) = 0
  ) THEN
    ALTER TABLE "catch_scan_candidates" DROP CONSTRAINT "catch_scan_candidates_status_check";
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'catch_scan_candidates_status_check'
      AND conrelid = 'catch_scan_candidates'::regclass
  ) THEN
    ALTER TABLE "catch_scan_candidates"
      ADD CONSTRAINT "catch_scan_candidates_status_check"
      CHECK ("status" IN ('concept', 'catch_draft', 'published')) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'catch_scan_candidates_review_status_check'
      AND conrelid = 'catch_scan_candidates'::regclass
  ) THEN
    ALTER TABLE "catch_scan_candidates"
      ADD CONSTRAINT "catch_scan_candidates_review_status_check"
      CHECK ("review_status" IN ('not_selected', 'pending_approval', 'approved', 'rejected', 'skipped')) NOT VALID;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'catch_scan_candidates_score_cap_check'
      AND conrelid = 'catch_scan_candidates'::regclass
  ) THEN
    ALTER TABLE "catch_scan_candidates"
      ADD CONSTRAINT "catch_scan_candidates_score_cap_check"
      CHECK ("score_cap" IS NULL OR "score_cap" BETWEEN 0 AND 100) NOT VALID;
  END IF;
END
$$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "catch_scan_candidates_tenant_daily_selection_key"
  ON "catch_scan_candidates" ("tenant_id", "daily_selection_day_key")
  WHERE "daily_selection_day_key" IS NOT NULL;
