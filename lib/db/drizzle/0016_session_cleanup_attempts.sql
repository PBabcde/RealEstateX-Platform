CREATE TABLE "session_cleanup_attempts" (
	"attempt_id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"target_environment" text NOT NULL,
	"target_database" text NOT NULL,
	"approval_reference" text NOT NULL,
	"reviewed_count" integer NOT NULL,
	"observed_count" integer,
	"outcome" text NOT NULL,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_cleanup_attempts_reviewed_count_check" CHECK ("session_cleanup_attempts"."reviewed_count" >= 0),
	CONSTRAINT "session_cleanup_attempts_observed_count_check" CHECK ("session_cleanup_attempts"."observed_count" is null or "session_cleanup_attempts"."observed_count" >= 0),
	CONSTRAINT "session_cleanup_attempts_outcome_check" CHECK ("session_cleanup_attempts"."outcome" in ('succeeded', 'rejected'))
);
--> statement-breakpoint
CREATE INDEX "session_cleanup_attempts_target_idx" ON "session_cleanup_attempts" USING btree ("target_environment","target_database","attempted_at");
