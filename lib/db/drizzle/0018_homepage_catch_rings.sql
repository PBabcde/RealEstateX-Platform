-- Add ring classification and source citation fields without replacing existing Catch rows.
ALTER TABLE IF EXISTS "homepage_catch_of_the_day"
  ADD COLUMN IF NOT EXISTS "search_ring" varchar(12),
  ADD COLUMN IF NOT EXISTS "ring3_region" varchar(16),
  ADD COLUMN IF NOT EXISTS "source_url" text;

DO $$
BEGIN
  IF to_regclass('homepage_catch_of_the_day') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'homepage_catch_of_the_day'::regclass
        AND conname = 'homepage_catch_search_ring_check'
    ) THEN
      ALTER TABLE "homepage_catch_of_the_day"
        ADD CONSTRAINT "homepage_catch_search_ring_check"
        CHECK ("search_ring" IS NULL OR "search_ring" IN ('ring1', 'ring2', 'ring3'));
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'homepage_catch_of_the_day'::regclass
        AND conname = 'homepage_catch_ring3_region_check'
    ) THEN
      ALTER TABLE "homepage_catch_of_the_day"
        ADD CONSTRAINT "homepage_catch_ring3_region_check"
        CHECK ("ring3_region" IS NULL OR "ring3_region" IN ('vlaanderen', 'portugal', 'panama'));
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'homepage_catch_of_the_day'::regclass
        AND conname = 'homepage_catch_ring3_pair_check'
    ) THEN
      ALTER TABLE "homepage_catch_of_the_day"
        ADD CONSTRAINT "homepage_catch_ring3_pair_check"
        CHECK ("ring3_region" IS NULL OR "search_ring" IS NOT DISTINCT FROM 'ring3');
    END IF;
    CREATE INDEX IF NOT EXISTS "homepage_catch_ring_active_updated_idx"
      ON "homepage_catch_of_the_day" ("search_ring", "is_active", "updated_at");
  END IF;
END
$$;
