-- Additive public-intake and homepage content tables; existing leads are retained.
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "role_segment" varchar(80);
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "source_form" varchar(80);
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "message" text;

CREATE TABLE IF NOT EXISTS "homepage_catch_of_the_day" (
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
);
CREATE INDEX IF NOT EXISTS "homepage_catch_active_updated_idx"
  ON "homepage_catch_of_the_day" ("is_active", "updated_at");

CREATE TABLE IF NOT EXISTS "newsfeed_posts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "title" varchar(180) NOT NULL,
  "summary" varchar(1200) NOT NULL,
  "content" text NOT NULL,
  "source_label" varchar(120),
  "source_url" text,
  "is_published" boolean NOT NULL DEFAULT false,
  "published_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "created_by" text
);
CREATE INDEX IF NOT EXISTS "newsfeed_posts_publication_idx"
  ON "newsfeed_posts" ("is_published", "published_at");

CREATE TABLE IF NOT EXISTS "community_posts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "author_name" varchar(80) NOT NULL,
  "message" varchar(1200) NOT NULL,
  "status" varchar(16) NOT NULL DEFAULT 'published',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "community_posts_status_check" CHECK ("status" IN ('published', 'hidden'))
);
CREATE INDEX IF NOT EXISTS "community_posts_status_created_idx"
  ON "community_posts" ("status", "created_at");

CREATE TABLE IF NOT EXISTS "business_settings" (
  "id" varchar(40) PRIMARY KEY DEFAULT 'manual-invoice',
  "iban" varchar(34),
  "show_iban_on_manual_invoices" boolean NOT NULL DEFAULT false,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  "updated_by" text
);
