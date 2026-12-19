-- Keep Catch publication explicit and preserve unknown candidate facts as NULL.
ALTER TABLE "homepage_catch_of_the_day"
  ADD COLUMN IF NOT EXISTS "offering_type" varchar(12),
  ADD COLUMN IF NOT EXISTS "floor_area_sqm" numeric(10, 2),
  ADD COLUMN IF NOT EXISTS "unit_count" integer,
  ADD COLUMN IF NOT EXISTS "owner_use_area_sqm" numeric(10, 2),
  ADD COLUMN IF NOT EXISTS "monthly_rent" numeric(12, 2),
  ADD COLUMN IF NOT EXISTS "wws_points" integer,
  ADD COLUMN IF NOT EXISTS "permit_status" varchar(16),
  ADD COLUMN IF NOT EXISTS "renovation_cost" numeric(15, 2),
  ADD COLUMN IF NOT EXISTS "monument_status" varchar(8),
  ADD COLUMN IF NOT EXISTS "vacancy_status" varchar(8),
  ADD COLUMN IF NOT EXISTS "availability_timing" varchar(40),
  ADD COLUMN IF NOT EXISTS "source_label" varchar(120),
  ADD COLUMN IF NOT EXISTS "published_at" timestamptz;

UPDATE "homepage_catch_of_the_day"
SET "published_at" = "updated_at"
WHERE "is_active" = true AND "published_at" IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'homepage_catch_offering_type_check') THEN
    ALTER TABLE "homepage_catch_of_the_day" ADD CONSTRAINT "homepage_catch_offering_type_check"
      CHECK ("offering_type" IS NULL OR "offering_type" IN ('koop', 'huur'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'homepage_catch_area_check') THEN
    ALTER TABLE "homepage_catch_of_the_day" ADD CONSTRAINT "homepage_catch_area_check"
      CHECK ("floor_area_sqm" IS NULL OR "floor_area_sqm" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'homepage_catch_units_check') THEN
    ALTER TABLE "homepage_catch_of_the_day" ADD CONSTRAINT "homepage_catch_units_check"
      CHECK ("unit_count" IS NULL OR "unit_count" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'homepage_catch_owner_area_check') THEN
    ALTER TABLE "homepage_catch_of_the_day" ADD CONSTRAINT "homepage_catch_owner_area_check"
      CHECK ("owner_use_area_sqm" IS NULL OR "owner_use_area_sqm" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'homepage_catch_rent_check') THEN
    ALTER TABLE "homepage_catch_of_the_day" ADD CONSTRAINT "homepage_catch_rent_check"
      CHECK ("monthly_rent" IS NULL OR "monthly_rent" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'homepage_catch_wws_check') THEN
    ALTER TABLE "homepage_catch_of_the_day" ADD CONSTRAINT "homepage_catch_wws_check"
      CHECK ("wws_points" IS NULL OR "wws_points" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'homepage_catch_permit_status_check') THEN
    ALTER TABLE "homepage_catch_of_the_day" ADD CONSTRAINT "homepage_catch_permit_status_check"
      CHECK ("permit_status" IS NULL OR "permit_status" IN ('not_checked', 'checked', 'not_required', 'blocked'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'homepage_catch_renovation_cost_check') THEN
    ALTER TABLE "homepage_catch_of_the_day" ADD CONSTRAINT "homepage_catch_renovation_cost_check"
      CHECK ("renovation_cost" IS NULL OR "renovation_cost" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'homepage_catch_monument_check') THEN
    ALTER TABLE "homepage_catch_of_the_day" ADD CONSTRAINT "homepage_catch_monument_check"
      CHECK ("monument_status" IS NULL OR "monument_status" IN ('yes', 'no'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'homepage_catch_vacancy_check') THEN
    ALTER TABLE "homepage_catch_of_the_day" ADD CONSTRAINT "homepage_catch_vacancy_check"
      CHECK ("vacancy_status" IS NULL OR "vacancy_status" IN ('yes', 'no'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'homepage_catch_timing_check') THEN
    ALTER TABLE "homepage_catch_of_the_day" ADD CONSTRAINT "homepage_catch_timing_check"
      CHECK ("availability_timing" IS NULL OR "availability_timing" IN ('0-3 maanden', '3-6 maanden', '6-12 maanden', 'flexibel'));
  END IF;
END
$$;
