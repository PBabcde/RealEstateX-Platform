ALTER TABLE IF EXISTS "traffic_events"
ADD COLUMN IF NOT EXISTS "platform" varchar(32);
