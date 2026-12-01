-- Point existing exports, campaigns and announcements at the configurable round model.
UPDATE "pdf_export_jobs" SET "deliverable_id" = 'round-' || "round" || '-submission' WHERE "deliverable_id" IS NULL;
--> statement-breakpoint
-- An empty admission_kinds array means "any admission path".
UPDATE "mail_campaigns" SET "admission_kinds" = CASE WHEN "round" = '1' THEN ARRAY(
	SELECT DISTINCT CASE method::text WHEN 'cv_screening' THEN 'application' ELSE 'promotion' END::round_admission_kind
	FROM unnest("admission_methods") AS method
) ELSE '{}'::round_admission_kind[] END WHERE "admission_kinds" IS NULL;
--> statement-breakpoint
UPDATE "user_announcements" SET "round_id" = "promoted_round"::text WHERE "round_id" IS NULL;
