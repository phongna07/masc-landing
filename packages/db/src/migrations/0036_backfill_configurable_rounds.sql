-- Backfill the configurable round model from the legacy per-round tables.
-- Legacy row ids are preserved so R2 object keys, deliveries and links remain valid.
-- The legacy tables are left untouched; they are removed in a later migration.

INSERT INTO "rounds" ("id", "slug", "name", "display_order", "team_size_min", "team_size_max",
	"admission_open", "submission_open", "is_ended", "dashboard_visible", "problem_statement_published",
	"track_mode", "preference_count")
SELECT r.id, 'round-' || r.id, r.name::jsonb, r.display_order, 3, 3,
	coalesce(a.is_open, r.id = '0.5'),
	coalesce(s.is_open, r.id = '0.5'),
	coalesce(e.is_ended, false),
	coalesce(d.is_visible, true),
	coalesce(p.is_published, false),
	r.track_mode::round_track_mode,
	3
FROM (VALUES
	('0.5', '{"en":"Preliminary Round","vi":"Vòng Sơ loại"}', 1, 'none'),
	('1', '{"en":"Round 1","vi":"Vòng 1"}', 2, 'ranked_preferences'),
	('2', '{"en":"Round 2","vi":"Vòng 2"}', 3, 'none'),
	('3', '{"en":"Practical Round","vi":"Vòng thực chiến"}', 4, 'none'),
	('4', '{"en":"Mini Case","vi":"Mini Case"}', 5, 'none'),
	('5', '{"en":"Final Slide Presentation","vi":"Final Slide Presentation"}', 6, 'none')
) AS r(id, name, display_order, track_mode)
LEFT JOIN "admission_settings" a ON a.round = r.id
LEFT JOIN "submission_settings" s ON s.round = r.id
LEFT JOIN "round_end_settings" e ON e.round = r.id
LEFT JOIN "dashboard_tab_settings" d ON d.round = r.id
LEFT JOIN "problem_statement_publication_settings" p ON p.round = r.id;
--> statement-breakpoint

INSERT INTO "round_admission_paths" ("id", "round_id", "kind", "source_round_id", "auto_approve", "form", "display_order")
VALUES
	('round-0.5-registration', '0.5', 'open_registration', NULL, false,
		'{"memberPhone":"off","memberFacebook":"off","cv":false,"proofs":{"enabled":false,"maxPerMember":10,"minMembers":0},"awarenessSource":true,"preferences":false,"gmailOnly":true,"customFields":[]}'::jsonb, 0),
	('round-1-application', '1', 'application', NULL, false,
		'{"memberPhone":"required","memberFacebook":"required","cv":true,"proofs":{"enabled":true,"maxPerMember":10,"minMembers":2},"awarenessSource":true,"preferences":true,"gmailOnly":true,"customFields":[]}'::jsonb, 0),
	('round-1-from-0.5', '1', 'promotion', '0.5', true, '{}'::jsonb, 1),
	('round-2-from-0.5', '2', 'promotion', '0.5', true, '{}'::jsonb, 0),
	('round-2-from-1', '2', 'promotion', '1', true, '{}'::jsonb, 1),
	('round-3-from-2', '3', 'promotion', '2', true, '{}'::jsonb, 0),
	('round-4-from-3', '4', 'promotion', '3', true, '{}'::jsonb, 0),
	('round-5-from-4', '5', 'promotion', '4', true, '{}'::jsonb, 0);
--> statement-breakpoint

INSERT INTO "round_tracks" ("id", "round_id", "name", "description", "display_order", "is_active", "submission_open", "created_at", "updated_at")
SELECT id, '1', name, description, display_order, is_active, is_submission_open, created_at, updated_at
FROM "preferences_settings";
--> statement-breakpoint

INSERT INTO "round_documents" ("id", "round_id", "track_id", "object_key", "original_filename", "mime_type", "file_size", "created_at", "updated_at")
SELECT gen_random_uuid()::text, '1', id, problem_statement_object_key, problem_statement_original_filename,
	problem_statement_mime_type, problem_statement_file_size, created_at, updated_at
FROM "preferences_settings"
WHERE problem_statement_object_key IS NOT NULL;
--> statement-breakpoint

INSERT INTO "round_documents" ("id", "round_id", "track_id", "object_key", "original_filename", "mime_type", "file_size", "created_at", "updated_at")
SELECT gen_random_uuid()::text, round, NULL, object_key, original_filename, mime_type, file_size, created_at, updated_at
FROM "round_problem_statements";
--> statement-breakpoint

INSERT INTO "round_deliverables" ("id", "round_id", "name", "filename_label", "display_order", "accepted_file_types",
	"max_attempts", "requires_track", "is_open")
SELECT 'round-' || d.round_id || '-submission', d.round_id, '{"en":"Submission","vi":"Bài nộp"}'::jsonb, d.label, 0,
	'{pdf,pptx}'::text[], 5, d.round_id = '1', true
FROM (VALUES
	('0.5', 'Preliminary Round Submission'),
	('1', 'Round 1 Submission'),
	('2', 'Round 2 Submission'),
	('3', 'Practical Round Submission'),
	('4', 'Mini Case Submission'),
	('5', 'Final Slide Presentation Submission')
) AS d(round_id, label);
--> statement-breakpoint

-- Round 0.5 (direct registration)
INSERT INTO "round_entries" ("id", "round_id", "admission_path_id", "source_entry_id", "lineage_id", "team_name",
	"captain_id", "captain_phone", "status", "is_eliminated", "approval_sequence", "awareness_source",
	"awareness_source_detail", "created_at", "updated_at")
SELECT id, '0.5', 'round-0.5-registration', NULL, id, team_name, captain_id, captain_phone, registration_status,
	is_eliminated, approval_sequence, awareness_source, awareness_source_detail, created_at, created_at
FROM "teams";
--> statement-breakpoint

INSERT INTO "round_entry_members" ("id", "entry_id", "round_id", "full_name", "email", "birth_date", "university_name", "is_captain")
SELECT id, team_id, '0.5', full_name, email, birth_date, university_name, is_captain FROM "members";
--> statement-breakpoint

-- Round 1 (CV application or promotion from 0.5)
INSERT INTO "round_entries" ("id", "round_id", "admission_path_id", "source_entry_id", "lineage_id", "team_name",
	"captain_id", "captain_phone", "status", "is_eliminated", "approval_sequence", "awareness_source",
	"awareness_source_detail", "preference_submitted_at", "track_id", "track_assigned_at", "created_at", "updated_at")
SELECT t.id, '1',
	CASE WHEN t.admission_method = 'cv_screening' THEN 'round-1-application' ELSE 'round-1-from-0.5' END,
	t.source_round_0_5_team_id, coalesce(src.lineage_id, t.id), t.team_name, t.captain_id, t.captain_phone,
	t.registration_status, t.is_eliminated, t.approval_sequence, t.awareness_source, t.awareness_source_detail,
	t.preference_submitted_at, t.assigned_track_id, CASE WHEN t.assigned_track_id IS NULL THEN NULL ELSE coalesce(t.assigned_at, now()) END,
	t.created_at, t.created_at
FROM "round_1_teams" t
LEFT JOIN "round_entries" src ON src.id = t.source_round_0_5_team_id;
--> statement-breakpoint

INSERT INTO "round_entry_members" ("id", "entry_id", "round_id", "full_name", "email", "birth_date", "university_name",
	"is_captain", "phone", "facebook_profile_url")
SELECT id, team_id, '1', full_name, email, birth_date, university_name, is_captain, phone, facebook_profile_url
FROM "round_1_members";
--> statement-breakpoint

INSERT INTO "round_entry_preferences" ("entry_id", "round_id", "track_id", "rank")
SELECT t.id, '1', p.track_id, p.rank::integer
FROM "round_1_teams" t
CROSS JOIN LATERAL unnest(t.preferences) WITH ORDINALITY AS p(track_id, rank);
--> statement-breakpoint

INSERT INTO "round_entry_files" ("id", "entry_id", "member_id", "kind", "object_key", "original_filename", "mime_type", "file_size", "created_at")
SELECT cv.id, m.team_id, cv.member_id, 'cv', cv.object_key, cv.original_filename, cv.mime_type, cv.file_size, cv.created_at
FROM "round_1_member_cvs" cv
JOIN "round_1_members" m ON m.id = cv.member_id;
--> statement-breakpoint

INSERT INTO "round_entry_files" ("id", "entry_id", "member_id", "kind", "object_key", "original_filename", "mime_type", "file_size", "created_at")
SELECT proof->>'id', m.team_id, cv.member_id, 'proof', proof->>'objectKey', proof->>'originalFilename',
	proof->>'mimeType', (proof->>'fileSize')::bigint, cv.created_at
FROM "round_1_member_cvs" cv
JOIN "round_1_members" m ON m.id = cv.member_id
CROSS JOIN LATERAL jsonb_array_elements(cv.proof_files) AS proof;
--> statement-breakpoint

-- Round 2 (promotion from 0.5 or 1)
INSERT INTO "round_entries" ("id", "round_id", "admission_path_id", "source_entry_id", "lineage_id", "team_name",
	"captain_id", "captain_phone", "status", "is_eliminated", "approval_sequence", "awareness_source",
	"awareness_source_detail", "created_at", "updated_at")
SELECT t.id, '2',
	CASE WHEN t.source_round_1_team_id IS NOT NULL THEN 'round-2-from-1' ELSE 'round-2-from-0.5' END,
	coalesce(t.source_round_1_team_id, t.source_round_0_5_team_id),
	coalesce(src.lineage_id, t.id), t.team_name, t.captain_id, t.captain_phone, t.registration_status,
	t.is_eliminated, t.approval_sequence, t.awareness_source, t.awareness_source_detail, t.created_at, t.created_at
FROM "round_2_teams" t
LEFT JOIN "round_entries" src ON src.id = coalesce(t.source_round_1_team_id, t.source_round_0_5_team_id);
--> statement-breakpoint

INSERT INTO "round_entry_members" ("id", "entry_id", "round_id", "full_name", "email", "birth_date", "university_name", "is_captain")
SELECT id, team_id, '2', full_name, email, birth_date, university_name, is_captain FROM "round_2_members";
--> statement-breakpoint

-- Rounds 3-5 (promotion from the previous round)
INSERT INTO "round_entries" ("id", "round_id", "admission_path_id", "source_entry_id", "lineage_id", "team_name",
	"captain_id", "captain_phone", "status", "is_eliminated", "approval_sequence", "awareness_source",
	"awareness_source_detail", "created_at", "updated_at")
SELECT t.id, '3', 'round-3-from-2', t.source_round_2_team_id, coalesce(src.lineage_id, t.id), t.team_name,
	t.captain_id, t.captain_phone, t.registration_status, t.is_eliminated, t.approval_sequence,
	t.awareness_source, t.awareness_source_detail, t.created_at, t.created_at
FROM "round_3_teams" t
LEFT JOIN "round_entries" src ON src.id = t.source_round_2_team_id;
--> statement-breakpoint

INSERT INTO "round_entry_members" ("id", "entry_id", "round_id", "full_name", "email", "birth_date", "university_name", "is_captain")
SELECT id, team_id, '3', full_name, email, birth_date, university_name, is_captain FROM "round_3_members";
--> statement-breakpoint

INSERT INTO "round_entries" ("id", "round_id", "admission_path_id", "source_entry_id", "lineage_id", "team_name",
	"captain_id", "captain_phone", "status", "is_eliminated", "approval_sequence", "awareness_source",
	"awareness_source_detail", "created_at", "updated_at")
SELECT t.id, '4', 'round-4-from-3', t.source_round_3_team_id, coalesce(src.lineage_id, t.id), t.team_name,
	t.captain_id, t.captain_phone, t.registration_status, t.is_eliminated, t.approval_sequence,
	t.awareness_source, t.awareness_source_detail, t.created_at, t.created_at
FROM "round_4_teams" t
LEFT JOIN "round_entries" src ON src.id = t.source_round_3_team_id;
--> statement-breakpoint

INSERT INTO "round_entry_members" ("id", "entry_id", "round_id", "full_name", "email", "birth_date", "university_name", "is_captain")
SELECT id, team_id, '4', full_name, email, birth_date, university_name, is_captain FROM "round_4_members";
--> statement-breakpoint

INSERT INTO "round_entries" ("id", "round_id", "admission_path_id", "source_entry_id", "lineage_id", "team_name",
	"captain_id", "captain_phone", "status", "is_eliminated", "approval_sequence", "awareness_source",
	"awareness_source_detail", "created_at", "updated_at")
SELECT t.id, '5', 'round-5-from-4', t.source_round_4_team_id, coalesce(src.lineage_id, t.id), t.team_name,
	t.captain_id, t.captain_phone, t.registration_status, t.is_eliminated, t.approval_sequence,
	t.awareness_source, t.awareness_source_detail, t.created_at, t.created_at
FROM "round_5_teams" t
LEFT JOIN "round_entries" src ON src.id = t.source_round_4_team_id;
--> statement-breakpoint

INSERT INTO "round_entry_members" ("id", "entry_id", "round_id", "full_name", "email", "birth_date", "university_name", "is_captain")
SELECT id, team_id, '5', full_name, email, birth_date, university_name, is_captain FROM "round_5_members";
--> statement-breakpoint

-- Submissions (one deliverable per legacy round)
INSERT INTO "round_entry_submissions" ("id", "round_id", "deliverable_id", "entry_id", "attempt_number", "submitted_by_member_id",
	"description", "object_key", "original_filename", "mime_type", "file_size", "feedback", "score", "feedback_published",
	"created_at", "updated_at")
SELECT id, round, 'round-' || round || '-submission', team_id, attempt_number, submitted_by_member_id, description, object_key,
	original_filename, mime_type, file_size, feedback, score, feedback_published, created_at, updated_at
FROM (
	SELECT id, round, team_id, attempt_number, submitted_by_member_id, description, object_key, original_filename, mime_type,
		file_size, feedback, score, feedback_published, created_at, updated_at FROM "round_submissions"
	UNION ALL SELECT id, round, team_id, attempt_number, submitted_by_member_id, description, object_key, original_filename, mime_type,
		file_size, feedback, score, feedback_published, created_at, updated_at FROM "round_1_submissions"
	UNION ALL SELECT id, round, team_id, attempt_number, submitted_by_member_id, description, object_key, original_filename, mime_type,
		file_size, feedback, score, feedback_published, created_at, updated_at FROM "round_2_submissions"
	UNION ALL SELECT id, round, team_id, attempt_number, submitted_by_member_id, description, object_key, original_filename, mime_type,
		file_size, feedback, score, feedback_published, created_at, updated_at FROM "round_3_submissions"
	UNION ALL SELECT id, round, team_id, attempt_number, submitted_by_member_id, description, object_key, original_filename, mime_type,
		file_size, feedback, score, feedback_published, created_at, updated_at FROM "round_4_submissions"
	UNION ALL SELECT id, round, team_id, attempt_number, submitted_by_member_id, description, object_key, original_filename, mime_type,
		file_size, feedback, score, feedback_published, created_at, updated_at FROM "round_5_submissions"
) AS legacy;
