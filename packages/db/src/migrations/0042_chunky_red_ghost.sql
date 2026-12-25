CREATE TABLE "mail_campaign_queue" (
	"campaign_id" text NOT NULL,
	"team_id" text NOT NULL,
	"requested_by_user_id" text NOT NULL,
	"lease_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_campaign_queue_pk" PRIMARY KEY("campaign_id","team_id")
);
--> statement-breakpoint
CREATE TABLE "worker_status" (
	"name" text PRIMARY KEY NOT NULL,
	"last_started_at" timestamp with time zone,
	"last_succeeded_at" timestamp with time zone,
	"last_failed_at" timestamp with time zone,
	"last_failure" text,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"last_result" jsonb,
	"last_maintenance_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "mail_campaign_queue" ADD CONSTRAINT "mail_campaign_queue_campaign_id_mail_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."mail_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mail_campaign_queue_created_idx" ON "mail_campaign_queue" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "round_entry_submissions_object_key_unique_idx" ON "round_entry_submissions" USING btree ("object_key");