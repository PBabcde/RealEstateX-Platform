-- Extend the existing CRM and manual campaign draft tables without replacing data.
ALTER TABLE "leads" ALTER COLUMN "email" DROP NOT NULL;

ALTER TABLE "campaign_drafts"
  ADD COLUMN IF NOT EXISTS "target_type" varchar(32) NOT NULL DEFAULT 'network_intro',
  ADD COLUMN IF NOT EXISTS "focus_circle" varchar(40) NOT NULL DEFAULT 'concept_opportunities',
  ADD COLUMN IF NOT EXISTS "language" varchar(2) NOT NULL DEFAULT 'nl',
  ADD COLUMN IF NOT EXISTS "summary" text;

DO $$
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
$$;
