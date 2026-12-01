ALTER TABLE "user_announcements" DROP CONSTRAINT "user_announcements_promoted_round_check";--> statement-breakpoint
DROP INDEX "pdf_export_jobs_one_active_round_idx";--> statement-breakpoint
ALTER TABLE "mail_campaigns" ALTER COLUMN "admission_kinds" SET DEFAULT '{}'::round_admission_kind[];--> statement-breakpoint
ALTER TABLE "mail_campaigns" ALTER COLUMN "admission_kinds" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "pdf_export_jobs" ALTER COLUMN "deliverable_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "user_announcements" ALTER COLUMN "round_id" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "pdf_export_jobs_one_active_deliverable_idx" ON "pdf_export_jobs" USING btree ("deliverable_id") WHERE "pdf_export_jobs"."status" in ('pending', 'processing');--> statement-breakpoint
ALTER TABLE "mail_campaigns" DROP COLUMN "admission_methods";--> statement-breakpoint
ALTER TABLE "user_announcements" DROP COLUMN "promoted_round";