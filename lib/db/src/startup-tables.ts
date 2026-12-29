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
  // Coolify may start the API without running Drizzle migrations first. Keep
  // the auth/tenant lookup compatible with the Drizzle schema at process start.
  `CREATE TABLE IF NOT EXISTS "users" (
    "id" varchar PRIMARY KEY DEFAULT gen_random_uuid()::text,
    "email" varchar,
    "first_name" varchar,
    "last_name" varchar,
    "profile_image_url" varchar,
    "role" varchar NOT NULL DEFAULT 'owner',
    "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT "users_email_unique" UNIQUE ("email"),
    CONSTRAINT "users_tenant_id_tenants_id_fk"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id")
  )`,
  `ALTER TABLE "users"
   ADD COLUMN IF NOT EXISTS "id" varchar DEFAULT gen_random_uuid()::text,
   ADD COLUMN IF NOT EXISTS "email" varchar,
   ADD COLUMN IF NOT EXISTS "first_name" varchar,
   ADD COLUMN IF NOT EXISTS "last_name" varchar,
   ADD COLUMN IF NOT EXISTS "profile_image_url" varchar,
   ADD COLUMN IF NOT EXISTS "role" varchar,
   ADD COLUMN IF NOT EXISTS "tenant_id" uuid,
   ADD COLUMN IF NOT EXISTS "created_at" timestamptz DEFAULT now(),
   ADD COLUMN IF NOT EXISTS "updated_at" timestamptz DEFAULT now()`,
  `UPDATE "users"
   SET "id" = gen_random_uuid()::text
   WHERE "id" IS NULL`,
  `UPDATE "users"
   SET "role" = 'member'
   WHERE "role" IS NULL`,
  // A missing tenant cannot be safely inferred. Leave legacy users unscoped so
  // tenant queries do not expose their records to the default tenant.
  `UPDATE "users"
   SET "created_at" = now()
   WHERE "created_at" IS NULL`,
  `UPDATE "users"
   SET "updated_at" = "created_at"
   WHERE "updated_at" IS NULL`,
  `ALTER TABLE "users"
   ALTER COLUMN "id" SET DEFAULT gen_random_uuid()::text,
   ALTER COLUMN "id" SET NOT NULL,
   ALTER COLUMN "role" SET DEFAULT 'owner',
   ALTER COLUMN "role" SET NOT NULL,
   ALTER COLUMN "tenant_id" SET DEFAULT '00000000-0000-0000-0000-000000000001',
   ALTER COLUMN "created_at" SET DEFAULT now(),
   ALTER COLUMN "created_at" SET NOT NULL,
   ALTER COLUMN "updated_at" SET DEFAULT now(),
   ALTER COLUMN "updated_at" SET NOT NULL`,
  `DO $$
   BEGIN
     IF NOT EXISTS (SELECT 1 FROM "users" WHERE "tenant_id" IS NULL) THEN
       ALTER TABLE "users" ALTER COLUMN "tenant_id" SET NOT NULL;
     END IF;
   END
   $$`,
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1
       FROM pg_index i
       JOIN pg_attribute a
         ON a.attrelid = i.indrelid
        AND a.attnum = i.indkey[0]
       WHERE i.indrelid = 'users'::regclass
         AND i.indisunique
         AND i.indnkeyatts = 1
         AND a.attname = 'id'
     ) THEN
       CREATE UNIQUE INDEX "users_id_unique_idx" ON "users" ("id");
     END IF;
   END
   $$`,
  `CREATE INDEX IF NOT EXISTS "users_tenant_id_idx"
   ON "users" ("tenant_id")`,
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'users'::regclass
         AND conname = 'users_tenant_id_tenants_id_fk'
     ) THEN
       ALTER TABLE "users"
         ADD CONSTRAINT "users_tenant_id_tenants_id_fk"
         FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id")
         NOT VALID;
     END IF;
   END
   $$`,
  // Property ownership intentionally has no users FK: legacy and PIN-only
  // owner IDs are valid application identities without a users row.
  `CREATE TABLE IF NOT EXISTS "properties" (
    "property_id" text PRIMARY KEY,
    "owner_id" text NOT NULL,
    "naam" text,
    "postcode" text,
    "plaats" text,
    "huurprijs" numeric(15, 2),
    "marktwaarde" numeric(15, 2),
    "adres" text NOT NULL,
    "type" text NOT NULL,
    "bouwjaar" integer NOT NULL,
    "woonoppervlak" double precision NOT NULL,
    "perceel" double precision,
    "energielabel" text NOT NULL,
    "kenmerken" jsonb NOT NULL DEFAULT '{}'::jsonb,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now()
  )`,
  `ALTER TABLE "properties"
   ADD COLUMN IF NOT EXISTS "property_id" text,
   ADD COLUMN IF NOT EXISTS "owner_id" text,
   ADD COLUMN IF NOT EXISTS "naam" text,
   ADD COLUMN IF NOT EXISTS "postcode" text,
   ADD COLUMN IF NOT EXISTS "plaats" text,
   ADD COLUMN IF NOT EXISTS "huurprijs" numeric(15, 2),
   ADD COLUMN IF NOT EXISTS "marktwaarde" numeric(15, 2),
   ADD COLUMN IF NOT EXISTS "adres" text,
   ADD COLUMN IF NOT EXISTS "type" text,
   ADD COLUMN IF NOT EXISTS "bouwjaar" integer,
   ADD COLUMN IF NOT EXISTS "woonoppervlak" double precision,
   ADD COLUMN IF NOT EXISTS "perceel" double precision,
   ADD COLUMN IF NOT EXISTS "energielabel" text,
   ADD COLUMN IF NOT EXISTS "kenmerken" jsonb DEFAULT '{}'::jsonb,
   ADD COLUMN IF NOT EXISTS "created_at" timestamptz DEFAULT now(),
   ADD COLUMN IF NOT EXISTS "updated_at" timestamptz DEFAULT now()`,
  // Backfill only NULL fields on existing rows; these statements never insert
  // property records. Zero is the numeric unknown marker for legacy rows.
  `UPDATE "properties"
   SET "property_id" = 'legacy-' || gen_random_uuid()::text
   WHERE "property_id" IS NULL`,
  `UPDATE "properties"
   SET "owner_id" = 'legacy'
   WHERE "owner_id" IS NULL`,
  `UPDATE "properties"
   SET "adres" = 'Onbekend'
   WHERE "adres" IS NULL`,
  `UPDATE "properties"
   SET "type" = 'Onbekend'
   WHERE "type" IS NULL`,
  `UPDATE "properties"
   SET "bouwjaar" = 0
   WHERE "bouwjaar" IS NULL`,
  `UPDATE "properties"
   SET "woonoppervlak" = 0
   WHERE "woonoppervlak" IS NULL`,
  `UPDATE "properties"
   SET "energielabel" = 'Onbekend'
   WHERE "energielabel" IS NULL`,
  `UPDATE "properties"
   SET "kenmerken" = '{}'::jsonb
   WHERE "kenmerken" IS NULL`,
  `UPDATE "properties"
   SET "created_at" = now()
   WHERE "created_at" IS NULL`,
  `UPDATE "properties"
   SET "updated_at" = "created_at"
   WHERE "updated_at" IS NULL`,
  `ALTER TABLE "properties"
   ALTER COLUMN "property_id" SET NOT NULL,
   ALTER COLUMN "owner_id" SET NOT NULL,
   ALTER COLUMN "adres" SET NOT NULL,
   ALTER COLUMN "type" SET NOT NULL,
   ALTER COLUMN "bouwjaar" SET NOT NULL,
   ALTER COLUMN "woonoppervlak" SET NOT NULL,
   ALTER COLUMN "energielabel" SET NOT NULL,
   ALTER COLUMN "kenmerken" SET DEFAULT '{}'::jsonb,
   ALTER COLUMN "kenmerken" SET NOT NULL,
   ALTER COLUMN "created_at" SET DEFAULT now(),
   ALTER COLUMN "created_at" SET NOT NULL,
   ALTER COLUMN "updated_at" SET DEFAULT now(),
   ALTER COLUMN "updated_at" SET NOT NULL`,
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1
       FROM pg_index i
       JOIN pg_attribute a
         ON a.attrelid = i.indrelid
        AND a.attnum = i.indkey[0]
       WHERE i.indrelid = 'properties'::regclass
         AND i.indisunique
         AND i.indnkeyatts = 1
         AND a.attname = 'property_id'
     ) THEN
       CREATE UNIQUE INDEX "properties_property_id_unique_idx"
       ON "properties" ("property_id");
     END IF;
   END
   $$`,
  `CREATE INDEX IF NOT EXISTS "properties_adres_idx"
   ON "properties" ("adres")`,
  `CREATE INDEX IF NOT EXISTS "properties_owner_id_idx"
   ON "properties" ("owner_id")`,
  `CREATE TABLE IF NOT EXISTS "trust_metadata" (
    "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    "entity_type" text NOT NULL,
    "entity_id" text NOT NULL,
    "source_class" text NOT NULL,
    "source_boundary" text NOT NULL,
    "source_reference" text,
    "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
    "content_hash" text,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT "trust_metadata_tenant_id_entity_type_entity_id_pk"
      PRIMARY KEY ("tenant_id", "entity_type", "entity_id"),
    CONSTRAINT "trust_metadata_source_class_check"
      CHECK ("source_class" IN ('CANONICAL', 'SHADOW', 'PAPER', 'LIVE')),
    CONSTRAINT "trust_metadata_tenant_id_tenants_id_fk"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id")
  )`,
  `ALTER TABLE "trust_metadata"
   ADD COLUMN IF NOT EXISTS "tenant_id" uuid DEFAULT '00000000-0000-0000-0000-000000000001'`,
  `ALTER TABLE "trust_metadata"
   ADD COLUMN IF NOT EXISTS "source_reference" text`,
  `ALTER TABLE "trust_metadata"
   ADD COLUMN IF NOT EXISTS "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb`,
  `ALTER TABLE "trust_metadata"
   ADD COLUMN IF NOT EXISTS "content_hash" text`,
  `ALTER TABLE "trust_metadata"
   ADD COLUMN IF NOT EXISTS "created_at" timestamptz NOT NULL DEFAULT now()`,
  `ALTER TABLE "trust_metadata"
   ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now()`,
  `UPDATE "trust_metadata"
   SET "tenant_id" = '00000000-0000-0000-0000-000000000001'
   WHERE "tenant_id" IS NULL`,
  `ALTER TABLE "trust_metadata"
   ALTER COLUMN "tenant_id" SET NOT NULL,
   ALTER COLUMN "metadata" SET NOT NULL,
   ALTER COLUMN "created_at" SET NOT NULL,
   ALTER COLUMN "updated_at" SET NOT NULL`,
  `DO $$
   DECLARE
     old_primary_key_oid oid;
     target_primary_key_exists boolean;
   BEGIN
     SELECT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'trust_metadata'::regclass
         AND contype = 'p'
         AND pg_get_constraintdef(oid) =
           'PRIMARY KEY (tenant_id, entity_type, entity_id)'
     ) INTO target_primary_key_exists;
     IF NOT target_primary_key_exists THEN
       SELECT oid INTO old_primary_key_oid
       FROM pg_constraint
       WHERE conrelid = 'trust_metadata'::regclass
         AND contype = 'p'
         AND conname = 'trust_metadata_entity_type_entity_id_pk'
         AND pg_get_constraintdef(oid) =
           'PRIMARY KEY (entity_type, entity_id)';
       IF old_primary_key_oid IS NOT NULL THEN
         ALTER TABLE "trust_metadata"
           DROP CONSTRAINT "trust_metadata_entity_type_entity_id_pk";
       ELSIF EXISTS (
         SELECT 1 FROM pg_constraint
         WHERE conrelid = 'trust_metadata'::regclass
           AND contype = 'p'
       ) THEN
         RAISE EXCEPTION 'trust_metadata has an unsupported primary key definition';
       END IF;
       ALTER TABLE "trust_metadata"
         ADD CONSTRAINT "trust_metadata_tenant_id_entity_type_entity_id_pk"
         PRIMARY KEY ("tenant_id", "entity_type", "entity_id");
     END IF;
   END
   $$`,
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'trust_metadata'::regclass
         AND conname = 'trust_metadata_source_class_check'
     ) THEN
       ALTER TABLE "trust_metadata"
         ADD CONSTRAINT "trust_metadata_source_class_check"
         CHECK ("source_class" IN ('CANONICAL', 'SHADOW', 'PAPER', 'LIVE'));
     END IF;
     IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'trust_metadata'::regclass
         AND conname = 'trust_metadata_tenant_id_tenants_id_fk'
     ) THEN
       ALTER TABLE "trust_metadata"
         ADD CONSTRAINT "trust_metadata_tenant_id_tenants_id_fk"
         FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id");
     END IF;
   END
   $$`,
  `DO $$
   BEGIN
     IF EXISTS (
       SELECT 1 FROM pg_index
       WHERE indexrelid = to_regclass('trust_metadata_boundary_idx')
         AND indrelid = 'trust_metadata'::regclass
         AND position('(tenant_id, source_boundary)' IN pg_get_indexdef(indexrelid)) = 0
     ) THEN
       DROP INDEX "trust_metadata_boundary_idx";
     END IF;
   END
   $$`,
  `CREATE INDEX IF NOT EXISTS "trust_metadata_boundary_idx"
   ON "trust_metadata" ("tenant_id", "source_boundary")`,
  `CREATE TABLE IF NOT EXISTS "module_data" (
    "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    "module_name" text NOT NULL,
    "data_key" text NOT NULL,
    "data" jsonb NOT NULL,
    "source_file" text,
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT "module_data_tenant_id_module_name_data_key_pk"
      PRIMARY KEY ("tenant_id", "module_name", "data_key"),
    CONSTRAINT "module_data_tenant_id_tenants_id_fk"
      FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id")
  )`,
  `ALTER TABLE "module_data"
   ADD COLUMN IF NOT EXISTS "tenant_id" uuid DEFAULT '00000000-0000-0000-0000-000000000001'`,
  `ALTER TABLE "module_data"
   ADD COLUMN IF NOT EXISTS "source_file" text`,
  `ALTER TABLE "module_data"
   ADD COLUMN IF NOT EXISTS "updated_at" timestamptz NOT NULL DEFAULT now()`,
  `UPDATE "module_data"
   SET "tenant_id" = '00000000-0000-0000-0000-000000000001'
   WHERE "tenant_id" IS NULL`,
  `ALTER TABLE "module_data"
   ALTER COLUMN "tenant_id" SET NOT NULL`,
  `UPDATE "module_data"
   SET "data" = jsonb_set("data", '{tenantId}', to_jsonb("tenant_id"::text), true)
   WHERE "module_name" = 'RealEstateX'
     AND "data_key" LIKE 'ragDocuments-%'
     AND jsonb_typeof("data") = 'object'
     AND NOT ("data" ? 'tenantId')`,
  `DO $$
   DECLARE
     old_primary_key_oid oid;
     target_primary_key_exists boolean;
   BEGIN
     SELECT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'module_data'::regclass
         AND contype = 'p'
         AND pg_get_constraintdef(oid) =
           'PRIMARY KEY (tenant_id, module_name, data_key)'
     ) INTO target_primary_key_exists;
     IF NOT target_primary_key_exists THEN
       SELECT oid INTO old_primary_key_oid
       FROM pg_constraint
       WHERE conrelid = 'module_data'::regclass
         AND contype = 'p'
         AND conname = 'module_data_module_name_data_key_pk'
         AND pg_get_constraintdef(oid) =
           'PRIMARY KEY (module_name, data_key)';
       IF old_primary_key_oid IS NOT NULL THEN
         ALTER TABLE "module_data"
           DROP CONSTRAINT "module_data_module_name_data_key_pk";
       ELSIF EXISTS (
         SELECT 1 FROM pg_constraint
         WHERE conrelid = 'module_data'::regclass
           AND contype = 'p'
       ) THEN
         RAISE EXCEPTION 'module_data has an unsupported primary key definition';
       END IF;
       ALTER TABLE "module_data"
         ADD CONSTRAINT "module_data_tenant_id_module_name_data_key_pk"
         PRIMARY KEY ("tenant_id", "module_name", "data_key");
     END IF;
   END
   $$`,
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'module_data'::regclass
         AND contype = 'f'
         AND conname = 'module_data_tenant_id_tenants_id_fk'
     ) THEN
       ALTER TABLE "module_data"
         ADD CONSTRAINT "module_data_tenant_id_tenants_id_fk"
         FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id");
     END IF;
   END
   $$`,
  `CREATE INDEX IF NOT EXISTS "module_data_tenant_updated_idx"
   ON "module_data" ("tenant_id", "updated_at")`,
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
    "address" varchar(240) NOT NULL DEFAULT '',
    "summary" varchar(1200) NOT NULL,
    "location" varchar(160) NOT NULL,
     "search_ring" varchar(12),
     "ring3_region" varchar(16),
    "property_type" varchar(100),
    "transformation_potential" varchar(500),
    "observed_at" date,
    "remainder_use" varchar(16),
    "asking_price" numeric(15, 2),
    "gross_yield_percent" numeric(6, 2),
    "energy_label" varchar(10),
     "offering_type" varchar(12),
     "floor_area_sqm" numeric(10, 2),
     "unit_count" integer,
     "owner_use_area_sqm" numeric(10, 2),
     "monthly_rent" numeric(12, 2),
     "wws_points" integer,
     "permit_status" varchar(16),
     "renovation_cost" numeric(15, 2),
     "monument_status" varchar(8),
     "vacancy_status" varchar(8),
     "availability_timing" varchar(40),
     "source_label" varchar(120),
      "source_url" text,
     "published_at" timestamptz,
    "detail_url" text,
    "is_active" boolean NOT NULL DEFAULT false,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    "created_by" text,
    "updated_by" text,
    CONSTRAINT "homepage_catch_price_check" CHECK ("asking_price" IS NULL OR "asking_price" >= 0),
    CONSTRAINT "homepage_catch_yield_check" CHECK ("gross_yield_percent" IS NULL OR "gross_yield_percent" BETWEEN 0 AND 100)
  )`,
  `ALTER TABLE "homepage_catch_of_the_day"
    ADD COLUMN IF NOT EXISTS "address" varchar(240) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS "transformation_potential" varchar(500),
    ADD COLUMN IF NOT EXISTS "observed_at" date,
    ADD COLUMN IF NOT EXISTS "remainder_use" varchar(16),
    ADD COLUMN IF NOT EXISTS "search_ring" varchar(12),
    ADD COLUMN IF NOT EXISTS "ring3_region" varchar(16),
    ADD COLUMN IF NOT EXISTS "source_url" text,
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
   ADD COLUMN IF NOT EXISTS "published_at" timestamptz,
   ADD COLUMN IF NOT EXISTS "feature_evidence" jsonb NOT NULL DEFAULT '{}'::jsonb`,
  `DO $$
   BEGIN
     IF EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'homepage_catch_of_the_day'::regclass
         AND conname = 'homepage_catch_ring3_region_check'
         AND position('spain' IN pg_get_constraintdef(oid)) = 0
     ) THEN
       ALTER TABLE "homepage_catch_of_the_day"
         DROP CONSTRAINT "homepage_catch_ring3_region_check";
     END IF;
     IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'homepage_catch_of_the_day'::regclass
         AND conname = 'homepage_catch_ring3_region_check'
     ) THEN
       ALTER TABLE "homepage_catch_of_the_day"
         ADD CONSTRAINT "homepage_catch_ring3_region_check"
         CHECK ("ring3_region" IS NULL OR "ring3_region" IN ('vlaanderen', 'spain', 'portugal', 'panama')) NOT VALID;
     END IF;
   END
   $$`,
  `UPDATE "homepage_catch_of_the_day"
   SET "published_at" = "updated_at"
   WHERE "is_active" = true AND "published_at" IS NULL`,
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conrelid = 'homepage_catch_of_the_day'::regclass
         AND conname = 'homepage_catch_remainder_use_check'
     ) THEN
       ALTER TABLE "homepage_catch_of_the_day"
         ADD CONSTRAINT "homepage_catch_remainder_use_check"
         CHECK ("remainder_use" IS NULL OR "remainder_use" IN ('rent', 'sell', 'rent_or_sell'));
     END IF;
   END;
   $$`,
  `DO $$
   BEGIN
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
   END;
   $$`,
  `CREATE INDEX IF NOT EXISTS "homepage_catch_active_updated_idx"
   ON "homepage_catch_of_the_day" ("is_active", "updated_at")`,
  `CREATE INDEX IF NOT EXISTS "homepage_catch_ring_active_updated_idx"
    ON "homepage_catch_of_the_day" ("search_ring", "is_active", "updated_at")`,
  `CREATE TABLE IF NOT EXISTS "newsfeed_posts" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "title" varchar(180) NOT NULL,
    "summary" varchar(1200) NOT NULL,
    "content" text NOT NULL,
    "source_label" varchar(120),
    "source_url" text,
    "source_id" uuid,
    "source_external_id" varchar(240),
    "source_topic" varchar(32),
    "why_relevant" text,
    "action_label" varchar(120),
    "is_automated" boolean NOT NULL DEFAULT false,
    "is_published" boolean NOT NULL DEFAULT false,
    "published_at" timestamptz,
    "archived_at" timestamptz,
    "restored_at" timestamptz,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    "created_by" text
  )`,
  `ALTER TABLE "newsfeed_posts"
    ADD COLUMN IF NOT EXISTS "source_id" uuid,
    ADD COLUMN IF NOT EXISTS "source_external_id" varchar(240),
    ADD COLUMN IF NOT EXISTS "source_topic" varchar(32),
    ADD COLUMN IF NOT EXISTS "why_relevant" text,
    ADD COLUMN IF NOT EXISTS "action_label" varchar(120),
    ADD COLUMN IF NOT EXISTS "is_automated" boolean NOT NULL DEFAULT false`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "newsfeed_posts_source_external_id_key"
    ON "newsfeed_posts" ("source_id", "source_external_id")
    WHERE "source_id" IS NOT NULL AND "source_external_id" IS NOT NULL`,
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
  // Scanner tables intentionally start empty. Registering a source never
  // causes network access; each run records an honest skipped/empty status
  // until an explicitly permitted connector is implemented.
  `CREATE TABLE IF NOT EXISTS "catch_scan_settings" (
    "id" varchar(40) PRIMARY KEY DEFAULT 'default',
    "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'
      REFERENCES "tenants" ("id") ON DELETE CASCADE,
    "enabled_target_ids" text[] NOT NULL DEFAULT ARRAY[]::text[],
    "daily_target_count" integer NOT NULL DEFAULT 1,
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    "updated_by" text,
    CONSTRAINT "catch_scan_settings_count_check" CHECK ("daily_target_count" BETWEEN 1 AND 7)
  )`,
  `ALTER TABLE "catch_scan_settings"
    ADD COLUMN IF NOT EXISTS "id" varchar(40) DEFAULT 'default',
    ADD COLUMN IF NOT EXISTS "tenant_id" uuid DEFAULT '00000000-0000-0000-0000-000000000001',
    ADD COLUMN IF NOT EXISTS "enabled_target_ids" text[] DEFAULT ARRAY[]::text[],
    ADD COLUMN IF NOT EXISTS "daily_target_count" integer DEFAULT 1,
    ADD COLUMN IF NOT EXISTS "updated_at" timestamptz DEFAULT now(),
    ADD COLUMN IF NOT EXISTS "updated_by" text`,
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM pg_index
       WHERE indrelid = 'catch_scan_settings'::regclass
         AND indisunique
         AND position('(id)' IN pg_get_indexdef(indexrelid)) > 0
     ) THEN
       CREATE UNIQUE INDEX "catch_scan_settings_id_compat_idx" ON "catch_scan_settings" ("id");
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_settings_tenant_id_tenants_id_fk' AND conrelid = 'catch_scan_settings'::regclass) THEN
       ALTER TABLE "catch_scan_settings" ADD CONSTRAINT "catch_scan_settings_tenant_id_tenants_id_fk"
         FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE NOT VALID;
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_settings_count_check' AND conrelid = 'catch_scan_settings'::regclass) THEN
       ALTER TABLE "catch_scan_settings" ADD CONSTRAINT "catch_scan_settings_count_check"
         CHECK ("daily_target_count" BETWEEN 1 AND 7) NOT VALID;
     END IF;
   END
   $$`,
  `CREATE TABLE IF NOT EXISTS "catch_scan_sources" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'
      REFERENCES "tenants" ("id") ON DELETE CASCADE,
    "name" varchar(160) NOT NULL,
    "url" text NOT NULL,
    "source_type" varchar(24) NOT NULL,
    "permission_status" varchar(24) NOT NULL DEFAULT 'needs_permission',
    "permission_requested_at" timestamptz,
    "license_terms_url" text,
    "photo_rights_status" varchar(12) NOT NULL DEFAULT 'unknown',
    "target_ids" text[] NOT NULL DEFAULT ARRAY[]::text[],
    "last_run_at" timestamptz,
    "last_run_status" varchar(32),
    "last_result_count" integer,
    "last_error_category" varchar(64),
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "updated_at" timestamptz NOT NULL DEFAULT now(),
    "created_by" text,
    CONSTRAINT "catch_scan_sources_type_check"
      CHECK ("source_type" IN ('rss', 'api', 'open_data', 'manual')),
    CONSTRAINT "catch_scan_sources_permission_check"
      CHECK ("permission_status" IN ('needs_permission', 'permission_requested', 'owner_confirmed', 'open_public_data', 'revoked')),
    CONSTRAINT "catch_scan_sources_photo_rights_check"
      CHECK ("photo_rights_status" IN ('yes', 'no', 'unknown'))
  )`,
  `ALTER TABLE "catch_scan_sources"
    ADD COLUMN IF NOT EXISTS "id" uuid DEFAULT gen_random_uuid(),
    ADD COLUMN IF NOT EXISTS "tenant_id" uuid DEFAULT '00000000-0000-0000-0000-000000000001',
    ADD COLUMN IF NOT EXISTS "name" varchar(160),
    ADD COLUMN IF NOT EXISTS "url" text,
    ADD COLUMN IF NOT EXISTS "source_type" varchar(24) DEFAULT 'manual',
    ADD COLUMN IF NOT EXISTS "permission_status" varchar(24) DEFAULT 'needs_permission',
    ADD COLUMN IF NOT EXISTS "target_ids" text[] DEFAULT ARRAY[]::text[],
    ADD COLUMN IF NOT EXISTS "last_run_at" timestamptz,
    ADD COLUMN IF NOT EXISTS "last_run_status" varchar(32),
    ADD COLUMN IF NOT EXISTS "last_result_count" integer,
    ADD COLUMN IF NOT EXISTS "last_error_category" varchar(64),
    ADD COLUMN IF NOT EXISTS "created_at" timestamptz DEFAULT now(),
    ADD COLUMN IF NOT EXISTS "updated_at" timestamptz DEFAULT now(),
    ADD COLUMN IF NOT EXISTS "created_by" text,
    ADD COLUMN IF NOT EXISTS "updated_by" text,
    ADD COLUMN IF NOT EXISTS "connector_kind" varchar(24) NOT NULL DEFAULT 'manual',
    ADD COLUMN IF NOT EXISTS "credential_env_name" varchar(128),
    ADD COLUMN IF NOT EXISTS "permission_evidence_url" text,
    ADD COLUMN IF NOT EXISTS "permission_confirmed_at" timestamptz,
    ADD COLUMN IF NOT EXISTS "permission_confirmed_by" text,
    ADD COLUMN IF NOT EXISTS "permission_requested_at" timestamptz,
    ADD COLUMN IF NOT EXISTS "license_terms_url" text,
    ADD COLUMN IF NOT EXISTS "photo_rights_status" varchar(12) NOT NULL DEFAULT 'unknown'`,
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM pg_index
       WHERE indrelid = 'catch_scan_sources'::regclass
         AND indisunique
         AND position('(id)' IN pg_get_indexdef(indexrelid)) > 0
     ) THEN
       CREATE UNIQUE INDEX "catch_scan_sources_id_compat_idx" ON "catch_scan_sources" ("id");
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_sources_tenant_id_tenants_id_fk' AND conrelid = 'catch_scan_sources'::regclass) THEN
       ALTER TABLE "catch_scan_sources" ADD CONSTRAINT "catch_scan_sources_tenant_id_tenants_id_fk"
         FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE NOT VALID;
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_sources_type_check' AND conrelid = 'catch_scan_sources'::regclass) THEN
       ALTER TABLE "catch_scan_sources" ADD CONSTRAINT "catch_scan_sources_type_check"
         CHECK ("source_type" IN ('rss', 'api', 'open_data', 'manual')) NOT VALID;
     END IF;
     IF EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conname = 'catch_scan_sources_permission_check'
         AND conrelid = 'catch_scan_sources'::regclass
         AND position('open_public_data' IN pg_get_constraintdef(oid)) = 0
     ) THEN
       ALTER TABLE "catch_scan_sources" DROP CONSTRAINT "catch_scan_sources_permission_check";
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_sources_permission_check' AND conrelid = 'catch_scan_sources'::regclass) THEN
       ALTER TABLE "catch_scan_sources" ADD CONSTRAINT "catch_scan_sources_permission_check"
         CHECK ("permission_status" IN ('needs_permission', 'permission_requested', 'owner_confirmed', 'open_public_data', 'revoked')) NOT VALID;
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_sources_photo_rights_check' AND conrelid = 'catch_scan_sources'::regclass) THEN
       ALTER TABLE "catch_scan_sources" ADD CONSTRAINT "catch_scan_sources_photo_rights_check"
         CHECK ("photo_rights_status" IN ('yes', 'no', 'unknown')) NOT VALID;
     END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_sources_connector_kind_check' AND conrelid = 'catch_scan_sources'::regclass) THEN
        ALTER TABLE "catch_scan_sources" ADD CONSTRAINT "catch_scan_sources_connector_kind_check"
          CHECK ("connector_kind" IN ('manual', 'rss', 'json_api', 'realworks_json')) NOT VALID;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_sources_credential_env_name_check' AND conrelid = 'catch_scan_sources'::regclass) THEN
        ALTER TABLE "catch_scan_sources" ADD CONSTRAINT "catch_scan_sources_credential_env_name_check"
          CHECK ("credential_env_name" IS NULL OR "credential_env_name" ~ '^[A-Z_][A-Z0-9_]{0,127}$') NOT VALID;
      END IF;
   END
   $$`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "catch_scan_sources_tenant_url_key"
    ON "catch_scan_sources" ("tenant_id", lower(btrim("url")))`,
  `CREATE INDEX IF NOT EXISTS "catch_scan_sources_tenant_permission_idx"
    ON "catch_scan_sources" ("tenant_id", "permission_status")`,
  `CREATE TABLE IF NOT EXISTS "catch_connector_runs" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'
      REFERENCES "tenants" ("id") ON DELETE CASCADE,
    "run_key" varchar(100) NOT NULL,
    "trigger" varchar(16) NOT NULL,
    "status" varchar(16) NOT NULL,
    "source_count" integer NOT NULL DEFAULT 0,
    "candidate_count" integer NOT NULL DEFAULT 0,
    "news_count" integer NOT NULL DEFAULT 0,
    "failure_count" integer NOT NULL DEFAULT 0,
    "safe_summary" varchar(400) NOT NULL DEFAULT '',
    "started_at" timestamptz NOT NULL DEFAULT now(),
    "completed_at" timestamptz,
    "created_by" text,
    CONSTRAINT "catch_connector_runs_trigger_check" CHECK ("trigger" IN ('pin', 'cron')),
    CONSTRAINT "catch_connector_runs_status_check" CHECK ("status" IN ('running', 'completed', 'partial', 'empty', 'failed')),
    CONSTRAINT "catch_connector_runs_tenant_run_key" UNIQUE ("tenant_id", "run_key")
  )`,
  `CREATE INDEX IF NOT EXISTS "catch_connector_runs_tenant_started_idx"
    ON "catch_connector_runs" ("tenant_id", "started_at")`,
  `CREATE TABLE IF NOT EXISTS "catch_connector_source_runs" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'
      REFERENCES "tenants" ("id") ON DELETE CASCADE,
    "run_id" uuid NOT NULL REFERENCES "catch_connector_runs" ("id") ON DELETE CASCADE,
    "source_id" uuid REFERENCES "catch_scan_sources" ("id") ON DELETE SET NULL,
    "status" varchar(32) NOT NULL,
    "candidate_count" integer NOT NULL DEFAULT 0,
    "news_count" integer NOT NULL DEFAULT 0,
    "error_category" varchar(48),
    "duration_ms" integer NOT NULL DEFAULT 0,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT "catch_connector_source_runs_status_check"
      CHECK ("status" IN ('completed', 'empty', 'permission_needed', 'credential_missing', 'connector_unavailable', 'failed'))
  )`,
  `CREATE INDEX IF NOT EXISTS "catch_connector_source_runs_tenant_run_idx"
    ON "catch_connector_source_runs" ("tenant_id", "run_id")`,
  `CREATE TABLE IF NOT EXISTS "catch_scan_runs" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'
      REFERENCES "tenants" ("id") ON DELETE CASCADE,
    "target_id" varchar(48) NOT NULL,
    "day_key" date NOT NULL,
    "status" varchar(24) NOT NULL,
    "source_count" integer NOT NULL DEFAULT 0,
    "result_count" integer NOT NULL DEFAULT 0,
    "explanation" varchar(500) NOT NULL,
    "started_at" timestamptz NOT NULL DEFAULT now(),
    "completed_at" timestamptz,
    "created_by" text,
    CONSTRAINT "catch_scan_runs_status_check" CHECK ("status" IN ('empty', 'skipped', 'failed'))
  )`,
  `ALTER TABLE "catch_scan_runs"
    ADD COLUMN IF NOT EXISTS "id" uuid DEFAULT gen_random_uuid(),
    ADD COLUMN IF NOT EXISTS "tenant_id" uuid DEFAULT '00000000-0000-0000-0000-000000000001',
    ADD COLUMN IF NOT EXISTS "target_id" varchar(48),
    ADD COLUMN IF NOT EXISTS "day_key" date,
    ADD COLUMN IF NOT EXISTS "status" varchar(24) DEFAULT 'skipped',
    ADD COLUMN IF NOT EXISTS "source_count" integer DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "result_count" integer DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "explanation" varchar(500) DEFAULT 'Onvolledige legacy-run; er is geen bron opgehaald.',
    ADD COLUMN IF NOT EXISTS "started_at" timestamptz DEFAULT now(),
    ADD COLUMN IF NOT EXISTS "completed_at" timestamptz,
    ADD COLUMN IF NOT EXISTS "created_by" text`,
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM pg_index
       WHERE indrelid = 'catch_scan_runs'::regclass
         AND indisunique
         AND position('(id)' IN pg_get_indexdef(indexrelid)) > 0
     ) THEN
       CREATE UNIQUE INDEX "catch_scan_runs_id_compat_idx" ON "catch_scan_runs" ("id");
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_runs_tenant_id_tenants_id_fk' AND conrelid = 'catch_scan_runs'::regclass) THEN
       ALTER TABLE "catch_scan_runs" ADD CONSTRAINT "catch_scan_runs_tenant_id_tenants_id_fk"
         FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE NOT VALID;
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_runs_status_check' AND conrelid = 'catch_scan_runs'::regclass) THEN
       ALTER TABLE "catch_scan_runs" ADD CONSTRAINT "catch_scan_runs_status_check"
         CHECK ("status" IN ('empty', 'skipped', 'failed')) NOT VALID;
     END IF;
   END
   $$`,
  `CREATE INDEX IF NOT EXISTS "catch_scan_runs_tenant_target_day_idx"
    ON "catch_scan_runs" ("tenant_id", "target_id", "day_key")`,
  `CREATE INDEX IF NOT EXISTS "catch_scan_runs_tenant_started_idx"
    ON "catch_scan_runs" ("tenant_id", "started_at")`,
  `CREATE TABLE IF NOT EXISTS "catch_scan_source_runs" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'
      REFERENCES "tenants" ("id") ON DELETE CASCADE,
    "run_id" uuid NOT NULL REFERENCES "catch_scan_runs" ("id") ON DELETE CASCADE,
    "source_id" uuid REFERENCES "catch_scan_sources" ("id") ON DELETE SET NULL,
    "source_name" varchar(160) NOT NULL,
    "source_url" text NOT NULL,
    "target_id" varchar(48) NOT NULL,
    "status" varchar(32) NOT NULL,
    "result_count" integer NOT NULL DEFAULT 0,
    "error_category" varchar(64),
    "duration_ms" integer NOT NULL DEFAULT 0,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT "catch_scan_source_runs_status_check"
      CHECK ("status" IN ('permission_needed', 'connector_unavailable', 'failed', 'empty'))
  )`,
  `ALTER TABLE "catch_scan_source_runs"
    ADD COLUMN IF NOT EXISTS "id" uuid DEFAULT gen_random_uuid(),
    ADD COLUMN IF NOT EXISTS "tenant_id" uuid DEFAULT '00000000-0000-0000-0000-000000000001',
    ADD COLUMN IF NOT EXISTS "run_id" uuid,
    ADD COLUMN IF NOT EXISTS "source_id" uuid,
    ADD COLUMN IF NOT EXISTS "source_name" varchar(160),
    ADD COLUMN IF NOT EXISTS "source_url" text,
    ADD COLUMN IF NOT EXISTS "target_id" varchar(48),
    ADD COLUMN IF NOT EXISTS "status" varchar(32) DEFAULT 'failed',
    ADD COLUMN IF NOT EXISTS "result_count" integer DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "error_category" varchar(64),
    ADD COLUMN IF NOT EXISTS "duration_ms" integer DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "created_at" timestamptz DEFAULT now()`,
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM pg_index
       WHERE indrelid = 'catch_scan_source_runs'::regclass
         AND indisunique
         AND position('(id)' IN pg_get_indexdef(indexrelid)) > 0
     ) THEN
       CREATE UNIQUE INDEX "catch_scan_source_runs_id_compat_idx" ON "catch_scan_source_runs" ("id");
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_source_runs_tenant_id_tenants_id_fk' AND conrelid = 'catch_scan_source_runs'::regclass) THEN
       ALTER TABLE "catch_scan_source_runs" ADD CONSTRAINT "catch_scan_source_runs_tenant_id_tenants_id_fk"
         FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE NOT VALID;
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_source_runs_status_check' AND conrelid = 'catch_scan_source_runs'::regclass) THEN
       ALTER TABLE "catch_scan_source_runs" ADD CONSTRAINT "catch_scan_source_runs_status_check"
         CHECK ("status" IN ('permission_needed', 'connector_unavailable', 'failed', 'empty')) NOT VALID;
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_source_runs_run_id_catch_scan_runs_id_fk' AND conrelid = 'catch_scan_source_runs'::regclass) THEN
       ALTER TABLE "catch_scan_source_runs" ADD CONSTRAINT "catch_scan_source_runs_run_id_catch_scan_runs_id_fk"
         FOREIGN KEY ("run_id") REFERENCES "catch_scan_runs" ("id") ON DELETE CASCADE NOT VALID;
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_source_runs_source_id_catch_scan_sources_id_fk' AND conrelid = 'catch_scan_source_runs'::regclass) THEN
       ALTER TABLE "catch_scan_source_runs" ADD CONSTRAINT "catch_scan_source_runs_source_id_catch_scan_sources_id_fk"
         FOREIGN KEY ("source_id") REFERENCES "catch_scan_sources" ("id") ON DELETE SET NULL NOT VALID;
     END IF;
   END
   $$`,
  `CREATE INDEX IF NOT EXISTS "catch_scan_source_runs_tenant_run_idx"
    ON "catch_scan_source_runs" ("tenant_id", "run_id")`,
  `CREATE INDEX IF NOT EXISTS "catch_scan_source_runs_tenant_source_idx"
    ON "catch_scan_source_runs" ("tenant_id", "source_id", "created_at")`,
  `CREATE TABLE IF NOT EXISTS "catch_scan_candidates" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    "tenant_id" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001'
      REFERENCES "tenants" ("id") ON DELETE CASCADE,
    "source_id" uuid REFERENCES "catch_scan_sources" ("id") ON DELETE SET NULL,
    "run_id" uuid REFERENCES "catch_scan_runs" ("id") ON DELETE SET NULL,
    "connector_run_id" uuid REFERENCES "catch_connector_runs" ("id") ON DELETE SET NULL,
    "catch_id" uuid REFERENCES "homepage_catch_of_the_day" ("id") ON DELETE SET NULL,
    "target_id" varchar(48) NOT NULL,
    "day_key" date NOT NULL,
    "source_name" varchar(160) NOT NULL,
    "source_url" text NOT NULL,
    "source_url_key" text NOT NULL,
    "title" varchar(180) NOT NULL,
    "address" varchar(240),
    "normalized_address" text,
    "location" varchar(160),
    "asking_price" numeric(15, 2),
    "citation_excerpt" text NOT NULL,
    "feature_evidence" jsonb NOT NULL DEFAULT '{}'::jsonb,
    "enrichment_evidence" jsonb NOT NULL DEFAULT '{}'::jsonb,
    "match_score" integer,
    "score_cap" integer,
    "score_cap_reason" text,
    "score_explanation" jsonb NOT NULL DEFAULT '[]'::jsonb,
    "score_version" varchar(48),
    "daily_selection_day_key" date,
    "selection_why" text,
    "risk_notes" jsonb NOT NULL DEFAULT '[]'::jsonb,
    "next_step" text,
    "review_status" varchar(24) NOT NULL DEFAULT 'not_selected',
    "reviewed_at" timestamptz,
    "reviewed_by" text,
    "status" varchar(24) NOT NULL DEFAULT 'concept',
    "intake_type" varchar(24) NOT NULL DEFAULT 'scanner',
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "created_by" text,
    CONSTRAINT "catch_scan_candidates_status_check" CHECK ("status" IN ('concept', 'catch_draft', 'published')),
    CONSTRAINT "catch_scan_candidates_score_check" CHECK ("match_score" IS NULL OR "match_score" BETWEEN 0 AND 100),
    CONSTRAINT "catch_scan_candidates_score_cap_check" CHECK ("score_cap" IS NULL OR "score_cap" BETWEEN 0 AND 100)
  )`,
  `ALTER TABLE "catch_scan_candidates"
    ADD COLUMN IF NOT EXISTS "id" uuid DEFAULT gen_random_uuid(),
    ADD COLUMN IF NOT EXISTS "tenant_id" uuid DEFAULT '00000000-0000-0000-0000-000000000001',
    ADD COLUMN IF NOT EXISTS "source_id" uuid,
    ADD COLUMN IF NOT EXISTS "run_id" uuid,
    ADD COLUMN IF NOT EXISTS "connector_run_id" uuid,
    ADD COLUMN IF NOT EXISTS "catch_id" uuid,
    ADD COLUMN IF NOT EXISTS "target_id" varchar(48),
    ADD COLUMN IF NOT EXISTS "day_key" date,
    ADD COLUMN IF NOT EXISTS "source_name" varchar(160),
    ADD COLUMN IF NOT EXISTS "source_url" text,
    ADD COLUMN IF NOT EXISTS "source_url_key" text,
    ADD COLUMN IF NOT EXISTS "external_id" varchar(240),
    ADD COLUMN IF NOT EXISTS "title" varchar(180),
    ADD COLUMN IF NOT EXISTS "address" varchar(240),
    ADD COLUMN IF NOT EXISTS "normalized_address" text,
    ADD COLUMN IF NOT EXISTS "location" varchar(160),
    ADD COLUMN IF NOT EXISTS "asking_price" numeric(15, 2),
    ADD COLUMN IF NOT EXISTS "citation_excerpt" text,
    ADD COLUMN IF NOT EXISTS "feature_evidence" jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS "enrichment_evidence" jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS "match_score" integer,
    ADD COLUMN IF NOT EXISTS "score_cap" integer,
    ADD COLUMN IF NOT EXISTS "score_cap_reason" text,
    ADD COLUMN IF NOT EXISTS "score_explanation" jsonb DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS "score_version" varchar(48),
    ADD COLUMN IF NOT EXISTS "daily_selection_day_key" date,
    ADD COLUMN IF NOT EXISTS "selection_why" text,
    ADD COLUMN IF NOT EXISTS "risk_notes" jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS "next_step" text,
    ADD COLUMN IF NOT EXISTS "review_status" varchar(24) NOT NULL DEFAULT 'not_selected',
    ADD COLUMN IF NOT EXISTS "reviewed_at" timestamptz,
    ADD COLUMN IF NOT EXISTS "reviewed_by" text,
    ADD COLUMN IF NOT EXISTS "status" varchar(24) DEFAULT 'concept',
    ADD COLUMN IF NOT EXISTS "intake_type" varchar(24) NOT NULL DEFAULT 'scanner',
    ADD COLUMN IF NOT EXISTS "created_at" timestamptz DEFAULT now(),
    ADD COLUMN IF NOT EXISTS "created_by" text`,
  `DO $$
   BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM pg_index
       WHERE indrelid = 'catch_scan_candidates'::regclass
         AND indisunique
         AND position('(id)' IN pg_get_indexdef(indexrelid)) > 0
     ) THEN
       CREATE UNIQUE INDEX "catch_scan_candidates_id_compat_idx" ON "catch_scan_candidates" ("id");
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_candidates_tenant_id_tenants_id_fk' AND conrelid = 'catch_scan_candidates'::regclass) THEN
       ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_tenant_id_tenants_id_fk"
         FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE CASCADE NOT VALID;
     END IF;
     IF EXISTS (
       SELECT 1 FROM pg_constraint
       WHERE conname = 'catch_scan_candidates_status_check'
         AND conrelid = 'catch_scan_candidates'::regclass
         AND position('published' IN pg_get_constraintdef(oid)) = 0
     ) THEN
       ALTER TABLE "catch_scan_candidates" DROP CONSTRAINT "catch_scan_candidates_status_check";
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_candidates_status_check' AND conrelid = 'catch_scan_candidates'::regclass) THEN
       ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_status_check"
         CHECK ("status" IN ('concept', 'catch_draft', 'published')) NOT VALID;
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_candidates_score_check' AND conrelid = 'catch_scan_candidates'::regclass) THEN
       ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_score_check"
         CHECK ("match_score" IS NULL OR "match_score" BETWEEN 0 AND 100) NOT VALID;
     END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_candidates_score_cap_check' AND conrelid = 'catch_scan_candidates'::regclass) THEN
        ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_score_cap_check"
          CHECK ("score_cap" IS NULL OR "score_cap" BETWEEN 0 AND 100) NOT VALID;
      END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_candidates_review_status_check' AND conrelid = 'catch_scan_candidates'::regclass) THEN
       ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_review_status_check"
         CHECK ("review_status" IN ('not_selected', 'pending_approval', 'approved', 'rejected', 'skipped')) NOT VALID;
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_candidates_intake_type_check' AND conrelid = 'catch_scan_candidates'::regclass) THEN
       ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_intake_type_check"
         CHECK ("intake_type" IN ('scanner', 'own_property', 'pasted_link', 'permitted_feed')) NOT VALID;
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_candidates_source_id_catch_scan_sources_id_fk' AND conrelid = 'catch_scan_candidates'::regclass) THEN
       ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_source_id_catch_scan_sources_id_fk"
         FOREIGN KEY ("source_id") REFERENCES "catch_scan_sources" ("id") ON DELETE SET NULL NOT VALID;
     END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_candidates_run_id_catch_scan_runs_id_fk' AND conrelid = 'catch_scan_candidates'::regclass) THEN
       ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_run_id_catch_scan_runs_id_fk"
         FOREIGN KEY ("run_id") REFERENCES "catch_scan_runs" ("id") ON DELETE SET NULL NOT VALID;
     END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_candidates_connector_run_id_catch_connector_runs_id_fk' AND conrelid = 'catch_scan_candidates'::regclass) THEN
        ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_connector_run_id_catch_connector_runs_id_fk"
          FOREIGN KEY ("connector_run_id") REFERENCES "catch_connector_runs" ("id") ON DELETE SET NULL NOT VALID;
      END IF;
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catch_scan_candidates_catch_id_homepage_catch_of_the_day_id_fk' AND conrelid = 'catch_scan_candidates'::regclass) THEN
       ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_catch_id_homepage_catch_of_the_day_id_fk"
         FOREIGN KEY ("catch_id") REFERENCES "homepage_catch_of_the_day" ("id") ON DELETE SET NULL NOT VALID;
     END IF;
   END
   $$`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "catch_scan_candidates_tenant_source_url_key"
    ON "catch_scan_candidates" ("tenant_id", "source_url_key")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "catch_scan_candidates_tenant_address_key"
    ON "catch_scan_candidates" ("tenant_id", "normalized_address")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "catch_scan_candidates_source_external_id_key"
    ON "catch_scan_candidates" ("tenant_id", "source_id", "external_id")
    WHERE "external_id" IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS "catch_scan_candidates_connector_run_idx"
    ON "catch_scan_candidates" ("tenant_id", "connector_run_id")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "catch_scan_candidates_tenant_daily_selection_key"
    ON "catch_scan_candidates" ("tenant_id", "daily_selection_day_key")
    WHERE "daily_selection_day_key" IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS "catch_scan_candidates_tenant_day_status_score_idx"
    ON "catch_scan_candidates" ("tenant_id", "day_key", "status", "match_score")`,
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
