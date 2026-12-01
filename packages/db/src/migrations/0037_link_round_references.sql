ALTER TABLE "mail_campaigns" ALTER COLUMN "round" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "pdf_export_jobs" ALTER COLUMN "round" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "mail_campaigns" ADD COLUMN "admission_kinds" "round_admission_kind"[];--> statement-breakpoint
ALTER TABLE "pdf_export_jobs" ADD COLUMN "deliverable_id" text;--> statement-breakpoint
ALTER TABLE "user_announcements" ADD COLUMN "round_id" text;--> statement-breakpoint
ALTER TABLE "mail_campaigns" ADD CONSTRAINT "mail_campaigns_round_rounds_id_fk" FOREIGN KEY ("round") REFERENCES "public"."rounds"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdf_export_jobs" ADD CONSTRAINT "pdf_export_jobs_round_rounds_id_fk" FOREIGN KEY ("round") REFERENCES "public"."rounds"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdf_export_jobs" ADD CONSTRAINT "pdf_export_jobs_deliverable_id_round_deliverables_id_fk" FOREIGN KEY ("deliverable_id") REFERENCES "public"."round_deliverables"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_announcements" ADD CONSTRAINT "user_announcements_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE restrict ON UPDATE no action;