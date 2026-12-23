CREATE TABLE "catch_scan_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-0000-0000-000000000001' NOT NULL,
	"source_id" uuid,
	"run_id" uuid,
	"catch_id" uuid,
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
	"feature_evidence" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"match_score" integer,
	"score_explanation" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" varchar(24) DEFAULT 'concept' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "catch_scan_candidates_status_check" CHECK ("catch_scan_candidates"."status" in ('concept', 'catch_draft')),
	CONSTRAINT "catch_scan_candidates_score_check" CHECK ("catch_scan_candidates"."match_score" is null or "catch_scan_candidates"."match_score" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "catch_scan_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-0000-0000-000000000001' NOT NULL,
	"target_id" varchar(48) NOT NULL,
	"day_key" date NOT NULL,
	"status" varchar(24) NOT NULL,
	"source_count" integer DEFAULT 0 NOT NULL,
	"result_count" integer DEFAULT 0 NOT NULL,
	"explanation" varchar(500) NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"created_by" text,
	CONSTRAINT "catch_scan_runs_status_check" CHECK ("catch_scan_runs"."status" in ('empty', 'skipped', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "catch_scan_settings" (
	"id" varchar(40) PRIMARY KEY DEFAULT 'default' NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-0000-0000-000000000001' NOT NULL,
	"enabled_target_ids" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"daily_target_count" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text,
	CONSTRAINT "catch_scan_settings_count_check" CHECK ("catch_scan_settings"."daily_target_count" between 1 and 7)
);
--> statement-breakpoint
CREATE TABLE "catch_scan_source_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-0000-0000-000000000001' NOT NULL,
	"run_id" uuid NOT NULL,
	"source_id" uuid,
	"source_name" varchar(160) NOT NULL,
	"source_url" text NOT NULL,
	"target_id" varchar(48) NOT NULL,
	"status" varchar(32) NOT NULL,
	"result_count" integer DEFAULT 0 NOT NULL,
	"error_category" varchar(64),
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catch_scan_source_runs_status_check" CHECK ("catch_scan_source_runs"."status" in ('permission_needed', 'connector_unavailable', 'failed', 'empty'))
);
--> statement-breakpoint
CREATE TABLE "catch_scan_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid DEFAULT '00000000-0000-0000-0000-000000000001' NOT NULL,
	"name" varchar(160) NOT NULL,
	"url" text NOT NULL,
	"source_type" varchar(24) NOT NULL,
	"permission_status" varchar(24) DEFAULT 'needs_permission' NOT NULL,
	"target_ids" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"last_run_at" timestamp with time zone,
	"last_run_status" varchar(32),
	"last_result_count" integer,
	"last_error_category" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"updated_by" text,
	CONSTRAINT "catch_scan_sources_type_check" CHECK ("catch_scan_sources"."source_type" in ('rss', 'api', 'open_data', 'manual')),
	CONSTRAINT "catch_scan_sources_permission_check" CHECK ("catch_scan_sources"."permission_status" in ('needs_permission', 'owner_confirmed', 'revoked'))
);
--> statement-breakpoint
ALTER TABLE "homepage_catch_of_the_day" DROP CONSTRAINT "homepage_catch_ring3_region_check";--> statement-breakpoint
ALTER TABLE "homepage_catch_of_the_day" ADD COLUMN "feature_evidence" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_source_id_catch_scan_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."catch_scan_sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_run_id_catch_scan_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."catch_scan_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catch_scan_candidates" ADD CONSTRAINT "catch_scan_candidates_catch_id_homepage_catch_of_the_day_id_fk" FOREIGN KEY ("catch_id") REFERENCES "public"."homepage_catch_of_the_day"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catch_scan_runs" ADD CONSTRAINT "catch_scan_runs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catch_scan_settings" ADD CONSTRAINT "catch_scan_settings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catch_scan_source_runs" ADD CONSTRAINT "catch_scan_source_runs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catch_scan_source_runs" ADD CONSTRAINT "catch_scan_source_runs_run_id_catch_scan_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."catch_scan_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catch_scan_source_runs" ADD CONSTRAINT "catch_scan_source_runs_source_id_catch_scan_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."catch_scan_sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catch_scan_sources" ADD CONSTRAINT "catch_scan_sources_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "catch_scan_candidates_tenant_source_url_key" ON "catch_scan_candidates" USING btree ("tenant_id","source_url_key");--> statement-breakpoint
CREATE UNIQUE INDEX "catch_scan_candidates_tenant_address_key" ON "catch_scan_candidates" USING btree ("tenant_id","normalized_address");--> statement-breakpoint
CREATE INDEX "catch_scan_candidates_tenant_day_status_score_idx" ON "catch_scan_candidates" USING btree ("tenant_id","day_key","status","match_score");--> statement-breakpoint
CREATE INDEX "catch_scan_runs_tenant_target_day_idx" ON "catch_scan_runs" USING btree ("tenant_id","target_id","day_key");--> statement-breakpoint
CREATE INDEX "catch_scan_runs_tenant_started_idx" ON "catch_scan_runs" USING btree ("tenant_id","started_at");--> statement-breakpoint
CREATE INDEX "catch_scan_source_runs_tenant_run_idx" ON "catch_scan_source_runs" USING btree ("tenant_id","run_id");--> statement-breakpoint
CREATE INDEX "catch_scan_source_runs_tenant_source_idx" ON "catch_scan_source_runs" USING btree ("tenant_id","source_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "catch_scan_sources_tenant_url_key" ON "catch_scan_sources" USING btree ("tenant_id",lower(btrim("url")));--> statement-breakpoint
CREATE INDEX "catch_scan_sources_tenant_permission_idx" ON "catch_scan_sources" USING btree ("tenant_id","permission_status");--> statement-breakpoint
ALTER TABLE "homepage_catch_of_the_day" ADD CONSTRAINT "homepage_catch_ring3_region_check" CHECK ("homepage_catch_of_the_day"."ring3_region" is null or "homepage_catch_of_the_day"."ring3_region" in ('vlaanderen', 'spain', 'portugal', 'panama'));