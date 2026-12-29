DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'catch_scan_sources_permission_check'
      AND conrelid = 'catch_scan_sources'::regclass
      AND position('open_public_data' IN pg_get_constraintdef(oid)) = 0
  ) THEN
    ALTER TABLE "catch_scan_sources" DROP CONSTRAINT "catch_scan_sources_permission_check";
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'catch_scan_sources_permission_check'
      AND conrelid = 'catch_scan_sources'::regclass
  ) THEN
    ALTER TABLE "catch_scan_sources"
      ADD CONSTRAINT "catch_scan_sources_permission_check"
      CHECK ("permission_status" IN ('needs_permission', 'permission_requested', 'owner_confirmed', 'open_public_data', 'revoked')) NOT VALID;
  END IF;
END
$$;
