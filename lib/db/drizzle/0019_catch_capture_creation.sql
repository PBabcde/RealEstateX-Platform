ALTER TABLE "homepage_catch_of_the_day" ADD COLUMN "address" varchar(240) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "homepage_catch_of_the_day" ADD COLUMN "transformation_potential" varchar(500);--> statement-breakpoint
ALTER TABLE "homepage_catch_of_the_day" ADD COLUMN "observed_at" date;