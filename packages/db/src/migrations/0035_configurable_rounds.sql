CREATE TYPE "public"."round_admission_kind" AS ENUM('open_registration', 'application', 'promotion');--> statement-breakpoint
CREATE TYPE "public"."round_entry_file_kind" AS ENUM('cv', 'proof');--> statement-breakpoint
CREATE TYPE "public"."round_track_mode" AS ENUM('none', 'admin_assign', 'ranked_preferences');--> statement-breakpoint
CREATE TABLE "round_admission_paths" (
	"id" text PRIMARY KEY NOT NULL,
	"round_id" text NOT NULL,
	"kind" "round_admission_kind" NOT NULL,
	"source_round_id" text,
	"auto_approve" boolean DEFAULT false NOT NULL,
	"form" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "round_admission_paths_source_check" CHECK ((
			("round_admission_paths"."kind" = 'promotion' and "round_admission_paths"."source_round_id" is not null and "round_admission_paths"."source_round_id" <> "round_admission_paths"."round_id")
			or ("round_admission_paths"."kind" <> 'promotion' and "round_admission_paths"."source_round_id" is null)
		))
);
--> statement-breakpoint
CREATE TABLE "round_deliverables" (
	"id" text PRIMARY KEY NOT NULL,
	"round_id" text NOT NULL,
	"name" jsonb NOT NULL,
	"filename_label" text NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"accepted_file_types" text[] DEFAULT '{pdf,pptx}'::text[] NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"max_file_size" bigint,
	"requires_track" boolean DEFAULT false NOT NULL,
	"is_open" boolean DEFAULT true NOT NULL,
	"archived_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "round_deliverables_id_round_unique" UNIQUE("id","round_id"),
	CONSTRAINT "round_deliverables_max_attempts_check" CHECK ("round_deliverables"."max_attempts" between 1 and 20),
	CONSTRAINT "round_deliverables_file_types_check" CHECK (cardinality("round_deliverables"."accepted_file_types") >= 1),
	CONSTRAINT "round_deliverables_max_file_size_check" CHECK ("round_deliverables"."max_file_size" is null or "round_deliverables"."max_file_size" > 0)
);
--> statement-breakpoint
CREATE TABLE "round_documents" (
	"id" text PRIMARY KEY NOT NULL,
	"round_id" text NOT NULL,
	"track_id" text,
	"object_key" text NOT NULL,
	"original_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"file_size" bigint NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "round_documents_file_check" CHECK ("round_documents"."mime_type" = 'application/pdf' and "round_documents"."file_size" > 0)
);
--> statement-breakpoint
CREATE TABLE "round_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"round_id" text NOT NULL,
	"admission_path_id" text NOT NULL,
	"source_entry_id" text,
	"lineage_id" text NOT NULL,
	"team_name" text NOT NULL,
	"captain_id" text NOT NULL,
	"captain_phone" text NOT NULL,
	"status" "registration_status" DEFAULT 'pending' NOT NULL,
	"is_eliminated" boolean DEFAULT false NOT NULL,
	"approval_sequence" integer DEFAULT 0 NOT NULL,
	"awareness_source" "registration_awareness_source",
	"awareness_source_detail" text,
	"preference_submitted_at" timestamp,
	"track_id" text,
	"track_assigned_at" timestamp,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "round_entries_id_round_unique" UNIQUE("id","round_id"),
	CONSTRAINT "round_entries_track_assignment_check" CHECK (("round_entries"."track_id" is null) = ("round_entries"."track_assigned_at" is null))
);
--> statement-breakpoint
CREATE TABLE "round_entry_files" (
	"id" text PRIMARY KEY NOT NULL,
	"entry_id" text NOT NULL,
	"member_id" text NOT NULL,
	"kind" "round_entry_file_kind" NOT NULL,
	"object_key" text NOT NULL,
	"original_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"file_size" bigint NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "round_entry_files_file_size_check" CHECK ("round_entry_files"."file_size" > 0)
);
--> statement-breakpoint
CREATE TABLE "round_entry_members" (
	"id" text PRIMARY KEY NOT NULL,
	"entry_id" text NOT NULL,
	"round_id" text NOT NULL,
	"full_name" text NOT NULL,
	"email" text NOT NULL,
	"birth_date" date NOT NULL,
	"university_name" text NOT NULL,
	"is_captain" boolean DEFAULT false NOT NULL,
	"phone" text,
	"facebook_profile_url" text,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "round_entry_preferences" (
	"entry_id" text NOT NULL,
	"round_id" text NOT NULL,
	"track_id" text NOT NULL,
	"rank" integer NOT NULL,
	CONSTRAINT "round_entry_preferences_pk" PRIMARY KEY("entry_id","rank"),
	CONSTRAINT "round_entry_preferences_rank_check" CHECK ("round_entry_preferences"."rank" between 1 and 10)
);
--> statement-breakpoint
CREATE TABLE "round_entry_submissions" (
	"id" text PRIMARY KEY NOT NULL,
	"round_id" text NOT NULL,
	"deliverable_id" text NOT NULL,
	"entry_id" text NOT NULL,
	"attempt_number" integer NOT NULL,
	"submitted_by_member_id" text NOT NULL,
	"description" text NOT NULL,
	"object_key" text NOT NULL,
	"original_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"file_size" bigint NOT NULL,
	"feedback" text,
	"score" double precision,
	"feedback_published" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "round_entry_submissions_attempt_check" CHECK ("round_entry_submissions"."attempt_number" >= 1),
	CONSTRAINT "round_entry_submissions_score_check" CHECK ("round_entry_submissions"."score" >= 0)
);
--> statement-breakpoint
CREATE TABLE "round_tracks" (
	"id" text PRIMARY KEY NOT NULL,
	"round_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"display_order" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"submission_open" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "round_tracks_id_round_unique" UNIQUE("id","round_id")
);
--> statement-breakpoint
CREATE TABLE "rounds" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"name" jsonb NOT NULL,
	"display_order" integer NOT NULL,
	"team_size_min" integer DEFAULT 3 NOT NULL,
	"team_size_max" integer DEFAULT 3 NOT NULL,
	"admission_open" boolean DEFAULT false NOT NULL,
	"submission_open" boolean DEFAULT false NOT NULL,
	"is_ended" boolean DEFAULT false NOT NULL,
	"dashboard_visible" boolean DEFAULT true NOT NULL,
	"problem_statement_published" boolean DEFAULT false NOT NULL,
	"track_mode" "round_track_mode" DEFAULT 'none' NOT NULL,
	"preference_count" integer DEFAULT 3 NOT NULL,
	"archived_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "rounds_slug_check" CHECK ("rounds"."slug" ~ '^[a-z0-9][a-z0-9.-]{0,63}$'),
	CONSTRAINT "rounds_team_size_check" CHECK ("rounds"."team_size_min" between 1 and 10
			and "rounds"."team_size_max" between "rounds"."team_size_min" and 10),
	CONSTRAINT "rounds_preference_count_check" CHECK ("rounds"."preference_count" between 1 and 10)
);
--> statement-breakpoint
ALTER TABLE "round_admission_paths" ADD CONSTRAINT "round_admission_paths_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_admission_paths" ADD CONSTRAINT "round_admission_paths_source_round_id_rounds_id_fk" FOREIGN KEY ("source_round_id") REFERENCES "public"."rounds"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_deliverables" ADD CONSTRAINT "round_deliverables_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_documents" ADD CONSTRAINT "round_documents_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_documents" ADD CONSTRAINT "round_documents_track_round_fk" FOREIGN KEY ("track_id","round_id") REFERENCES "public"."round_tracks"("id","round_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entries" ADD CONSTRAINT "round_entries_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entries" ADD CONSTRAINT "round_entries_admission_path_id_round_admission_paths_id_fk" FOREIGN KEY ("admission_path_id") REFERENCES "public"."round_admission_paths"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entries" ADD CONSTRAINT "round_entries_captain_id_user_id_fk" FOREIGN KEY ("captain_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entries" ADD CONSTRAINT "round_entries_source_entry_fk" FOREIGN KEY ("source_entry_id") REFERENCES "public"."round_entries"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entries" ADD CONSTRAINT "round_entries_track_round_fk" FOREIGN KEY ("track_id","round_id") REFERENCES "public"."round_tracks"("id","round_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entry_files" ADD CONSTRAINT "round_entry_files_entry_id_round_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."round_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entry_files" ADD CONSTRAINT "round_entry_files_member_id_round_entry_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."round_entry_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entry_members" ADD CONSTRAINT "round_entry_members_entry_round_fk" FOREIGN KEY ("entry_id","round_id") REFERENCES "public"."round_entries"("id","round_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entry_preferences" ADD CONSTRAINT "round_entry_preferences_entry_round_fk" FOREIGN KEY ("entry_id","round_id") REFERENCES "public"."round_entries"("id","round_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entry_preferences" ADD CONSTRAINT "round_entry_preferences_track_round_fk" FOREIGN KEY ("track_id","round_id") REFERENCES "public"."round_tracks"("id","round_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entry_submissions" ADD CONSTRAINT "round_entry_submissions_submitted_by_member_id_round_entry_members_id_fk" FOREIGN KEY ("submitted_by_member_id") REFERENCES "public"."round_entry_members"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entry_submissions" ADD CONSTRAINT "round_entry_submissions_deliverable_round_fk" FOREIGN KEY ("deliverable_id","round_id") REFERENCES "public"."round_deliverables"("id","round_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_entry_submissions" ADD CONSTRAINT "round_entry_submissions_entry_round_fk" FOREIGN KEY ("entry_id","round_id") REFERENCES "public"."round_entries"("id","round_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_tracks" ADD CONSTRAINT "round_tracks_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "round_admission_paths_round_idx" ON "round_admission_paths" USING btree ("round_id","display_order");--> statement-breakpoint
CREATE UNIQUE INDEX "round_admission_paths_one_registration_idx" ON "round_admission_paths" USING btree ("round_id") WHERE "round_admission_paths"."kind" <> 'promotion';--> statement-breakpoint
CREATE UNIQUE INDEX "round_admission_paths_promotion_source_idx" ON "round_admission_paths" USING btree ("round_id","source_round_id") WHERE "round_admission_paths"."kind" = 'promotion';--> statement-breakpoint
CREATE INDEX "round_deliverables_round_order_idx" ON "round_deliverables" USING btree ("round_id","display_order");--> statement-breakpoint
CREATE UNIQUE INDEX "round_documents_object_key_unique_idx" ON "round_documents" USING btree ("object_key");--> statement-breakpoint
CREATE UNIQUE INDEX "round_documents_round_unique_idx" ON "round_documents" USING btree ("round_id") WHERE "round_documents"."track_id" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "round_documents_track_unique_idx" ON "round_documents" USING btree ("track_id") WHERE "round_documents"."track_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "round_entries_round_captain_unique_idx" ON "round_entries" USING btree ("round_id","captain_id");--> statement-breakpoint
CREATE UNIQUE INDEX "round_entries_round_source_unique_idx" ON "round_entries" USING btree ("round_id","source_entry_id") WHERE "round_entries"."source_entry_id" is not null;--> statement-breakpoint
CREATE INDEX "round_entries_round_status_idx" ON "round_entries" USING btree ("round_id","status");--> statement-breakpoint
CREATE INDEX "round_entries_lineage_idx" ON "round_entries" USING btree ("lineage_id");--> statement-breakpoint
CREATE INDEX "round_entries_track_idx" ON "round_entries" USING btree ("track_id");--> statement-breakpoint
CREATE UNIQUE INDEX "round_entry_files_object_key_unique_idx" ON "round_entry_files" USING btree ("object_key");--> statement-breakpoint
CREATE UNIQUE INDEX "round_entry_files_one_cv_per_member_idx" ON "round_entry_files" USING btree ("member_id") WHERE "round_entry_files"."kind" = 'cv';--> statement-breakpoint
CREATE INDEX "round_entry_files_entry_idx" ON "round_entry_files" USING btree ("entry_id");--> statement-breakpoint
CREATE INDEX "round_entry_members_entry_idx" ON "round_entry_members" USING btree ("entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "round_entry_members_round_email_unique_idx" ON "round_entry_members" USING btree ("round_id",lower("email"));--> statement-breakpoint
CREATE UNIQUE INDEX "round_entry_members_one_captain_idx" ON "round_entry_members" USING btree ("entry_id") WHERE "round_entry_members"."is_captain" = true;--> statement-breakpoint
CREATE UNIQUE INDEX "round_entry_preferences_entry_track_unique_idx" ON "round_entry_preferences" USING btree ("entry_id","track_id");--> statement-breakpoint
CREATE UNIQUE INDEX "round_entry_submissions_attempt_unique_idx" ON "round_entry_submissions" USING btree ("deliverable_id","entry_id","attempt_number");--> statement-breakpoint
CREATE INDEX "round_entry_submissions_deliverable_updated_idx" ON "round_entry_submissions" USING btree ("deliverable_id","updated_at");--> statement-breakpoint
CREATE INDEX "round_entry_submissions_entry_idx" ON "round_entry_submissions" USING btree ("entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "round_tracks_round_name_unique_idx" ON "round_tracks" USING btree ("round_id",lower(btrim("name")));--> statement-breakpoint
CREATE INDEX "round_tracks_round_order_idx" ON "round_tracks" USING btree ("round_id","display_order","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "rounds_slug_unique_idx" ON "rounds" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "rounds_display_order_idx" ON "rounds" USING btree ("display_order");