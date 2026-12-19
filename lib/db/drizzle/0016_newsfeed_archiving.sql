ALTER TABLE IF EXISTS "newsfeed_posts"
ADD COLUMN IF NOT EXISTS "archived_at" timestamptz;
--> statement-breakpoint
ALTER TABLE IF EXISTS "newsfeed_posts"
ADD COLUMN IF NOT EXISTS "restored_at" timestamptz;
