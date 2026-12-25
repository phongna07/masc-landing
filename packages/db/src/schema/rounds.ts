import { sql } from "drizzle-orm";
import {
	bigint,
	boolean,
	check,
	date,
	doublePrecision,
	foreignKey,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	primaryKey,
	text,
	timestamp,
	unique,
	uniqueIndex,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { registrationAwarenessSource, registrationStatus } from "./registration";

export type LocalizedText = { en: string; vi: string };

export const roundTrackMode = pgEnum("round_track_mode", [
	"none",
	"admin_assign",
	"ranked_preferences",
]);

export const roundAdmissionKind = pgEnum("round_admission_kind", [
	"open_registration",
	"application",
	"promotion",
]);

export const roundEntryFileKind = pgEnum("round_entry_file_kind", ["cv", "proof"]);

/**
 * A competition round. Its behavior is composed from admission paths, tracks,
 * deliverables and documents; the round row holds the operational switches.
 */
export const rounds = pgTable(
	"rounds",
	{
		id: text("id").$defaultFn(() => crypto.randomUUID()).primaryKey(),
		slug: text("slug").notNull(),
		name: jsonb("name").$type<LocalizedText>().notNull(),
		tagline: jsonb("tagline").$type<LocalizedText>(),
		description: jsonb("description").$type<LocalizedText>(),
		eliminationMessage: jsonb("elimination_message").$type<LocalizedText>(),
		displayOrder: integer("display_order").notNull(),
		teamSizeMin: integer("team_size_min").default(3).notNull(),
		teamSizeMax: integer("team_size_max").default(3).notNull(),
		admissionOpen: boolean("admission_open").default(false).notNull(),
		submissionOpen: boolean("submission_open").default(false).notNull(),
		isEnded: boolean("is_ended").default(false).notNull(),
		dashboardVisible: boolean("dashboard_visible").default(true).notNull(),
		problemStatementPublished: boolean("problem_statement_published").default(false).notNull(),
		trackMode: roundTrackMode("track_mode").default("none").notNull(),
		preferenceCount: integer("preference_count").default(3).notNull(),
		archivedAt: timestamp("archived_at"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		uniqueIndex("rounds_slug_unique_idx").on(table.slug),
		index("rounds_display_order_idx").on(table.displayOrder),
		check("rounds_slug_check", sql`${table.slug} ~ '^[a-z0-9][a-z0-9.-]{0,63}$'`),
		check("rounds_team_size_check", sql`${table.teamSizeMin} between 1 and 10
			and ${table.teamSizeMax} between ${table.teamSizeMin} and 10`),
		check("rounds_preference_count_check", sql`${table.preferenceCount} between 1 and 10`),
	],
);

/** How a team can enter a round: registration form, reviewed application, or promotion. */
export const roundAdmissionPaths = pgTable(
	"round_admission_paths",
	{
		id: text("id").$defaultFn(() => crypto.randomUUID()).primaryKey(),
		roundId: text("round_id").notNull().references(() => rounds.id, { onDelete: "cascade" }),
		kind: roundAdmissionKind("kind").notNull(),
		sourceRoundId: text("source_round_id").references(() => rounds.id, { onDelete: "restrict" }),
		autoApprove: boolean("auto_approve").default(false).notNull(),
		form: jsonb("form").$type<Record<string, unknown>>().default(sql`'{}'::jsonb`).notNull(),
		displayOrder: integer("display_order").default(0).notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		index("round_admission_paths_round_idx").on(table.roundId, table.displayOrder),
		uniqueIndex("round_admission_paths_one_registration_idx").on(table.roundId)
			.where(sql`${table.kind} <> 'promotion'`),
		uniqueIndex("round_admission_paths_promotion_source_idx").on(table.roundId, table.sourceRoundId)
			.where(sql`${table.kind} = 'promotion'`),
		check("round_admission_paths_source_check", sql`(
			(${table.kind} = 'promotion' and ${table.sourceRoundId} is not null and ${table.sourceRoundId} <> ${table.roundId})
			or (${table.kind} <> 'promotion' and ${table.sourceRoundId} is null)
		)`),
	],
);

export const roundTracks = pgTable(
	"round_tracks",
	{
		id: text("id").$defaultFn(() => crypto.randomUUID()).primaryKey(),
		roundId: text("round_id").notNull().references(() => rounds.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		description: text("description"),
		displayOrder: integer("display_order").notNull(),
		isActive: boolean("is_active").default(true).notNull(),
		submissionOpen: boolean("submission_open").default(false).notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		unique("round_tracks_id_round_unique").on(table.id, table.roundId),
		uniqueIndex("round_tracks_round_name_unique_idx").on(table.roundId, sql`lower(btrim(${table.name}))`),
		index("round_tracks_round_order_idx").on(table.roundId, table.displayOrder, table.createdAt),
	],
);

/** One team's participation in one round. */
export const roundEntries = pgTable(
	"round_entries",
	{
		id: text("id").$defaultFn(() => crypto.randomUUID()).primaryKey(),
		roundId: text("round_id").notNull().references(() => rounds.id, { onDelete: "restrict" }),
		admissionPathId: text("admission_path_id").notNull()
			.references(() => roundAdmissionPaths.id, { onDelete: "restrict" }),
		sourceEntryId: text("source_entry_id"),
		lineageId: text("lineage_id").notNull(),
		teamName: text("team_name").notNull(),
		captainId: text("captain_id").notNull().references(() => user.id, { onDelete: "restrict" }),
		captainPhone: text("captain_phone").notNull(),
		status: registrationStatus("status").default("pending").notNull(),
		isEliminated: boolean("is_eliminated").default(false).notNull(),
		approvalSequence: integer("approval_sequence").default(0).notNull(),
		awarenessSource: registrationAwarenessSource("awareness_source"),
		awarenessSourceDetail: text("awareness_source_detail"),
		preferenceSubmittedAt: timestamp("preference_submitted_at"),
		trackId: text("track_id"),
		trackAssignedAt: timestamp("track_assigned_at"),
		answers: jsonb("answers").$type<Record<string, string>>().default(sql`'{}'::jsonb`).notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		unique("round_entries_id_round_unique").on(table.id, table.roundId),
		uniqueIndex("round_entries_round_captain_unique_idx").on(table.roundId, table.captainId),
		uniqueIndex("round_entries_round_source_unique_idx").on(table.roundId, table.sourceEntryId)
			.where(sql`${table.sourceEntryId} is not null`),
		index("round_entries_round_status_idx").on(table.roundId, table.status),
		index("round_entries_lineage_idx").on(table.lineageId),
		index("round_entries_track_idx").on(table.trackId),
		foreignKey({ columns: [table.sourceEntryId], foreignColumns: [table.id], name: "round_entries_source_entry_fk" })
			.onDelete("restrict"),
		foreignKey({
			columns: [table.trackId, table.roundId],
			foreignColumns: [roundTracks.id, roundTracks.roundId],
			name: "round_entries_track_round_fk",
		}).onDelete("restrict"),
		check("round_entries_track_assignment_check", sql`(${table.trackId} is null) = (${table.trackAssignedAt} is null)`),
	],
);

export const roundEntryMembers = pgTable(
	"round_entry_members",
	{
		id: text("id").$defaultFn(() => crypto.randomUUID()).primaryKey(),
		entryId: text("entry_id").notNull(),
		roundId: text("round_id").notNull(),
		fullName: text("full_name").notNull(),
		email: text("email").notNull(),
		birthdate: date("birth_date", { mode: "string" }).notNull(),
		universityName: text("university_name").notNull(),
		isCaptain: boolean("is_captain").default(false).notNull(),
		phone: text("phone"),
		facebookProfileUrl: text("facebook_profile_url"),
		answers: jsonb("answers").$type<Record<string, string>>().default(sql`'{}'::jsonb`).notNull(),
	},
	(table) => [
		foreignKey({
			columns: [table.entryId, table.roundId],
			foreignColumns: [roundEntries.id, roundEntries.roundId],
			name: "round_entry_members_entry_round_fk",
		}).onDelete("cascade"),
		index("round_entry_members_entry_idx").on(table.entryId),
		uniqueIndex("round_entry_members_round_email_unique_idx").on(table.roundId, sql`lower(${table.email})`),
		uniqueIndex("round_entry_members_one_captain_idx").on(table.entryId).where(sql`${table.isCaptain} = true`),
	],
);

/** Files collected by an admission form (member CVs and supporting proofs). */
export const roundEntryFiles = pgTable(
	"round_entry_files",
	{
		id: text("id").$defaultFn(() => crypto.randomUUID()).primaryKey(),
		entryId: text("entry_id").notNull().references(() => roundEntries.id, { onDelete: "cascade" }),
		memberId: text("member_id").notNull().references(() => roundEntryMembers.id, { onDelete: "cascade" }),
		kind: roundEntryFileKind("kind").notNull(),
		objectKey: text("object_key").notNull(),
		originalFilename: text("original_filename").notNull(),
		mimeType: text("mime_type").notNull(),
		fileSize: bigint("file_size", { mode: "number" }).notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
	},
	(table) => [
		uniqueIndex("round_entry_files_object_key_unique_idx").on(table.objectKey),
		uniqueIndex("round_entry_files_one_cv_per_member_idx").on(table.memberId).where(sql`${table.kind} = 'cv'`),
		index("round_entry_files_entry_idx").on(table.entryId),
		check("round_entry_files_file_size_check", sql`${table.fileSize} > 0`),
	],
);

export const roundEntryPreferences = pgTable(
	"round_entry_preferences",
	{
		entryId: text("entry_id").notNull(),
		roundId: text("round_id").notNull(),
		trackId: text("track_id").notNull(),
		rank: integer("rank").notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.entryId, table.rank], name: "round_entry_preferences_pk" }),
		uniqueIndex("round_entry_preferences_entry_track_unique_idx").on(table.entryId, table.trackId),
		foreignKey({
			columns: [table.entryId, table.roundId],
			foreignColumns: [roundEntries.id, roundEntries.roundId],
			name: "round_entry_preferences_entry_round_fk",
		}).onDelete("cascade"),
		foreignKey({
			columns: [table.trackId, table.roundId],
			foreignColumns: [roundTracks.id, roundTracks.roundId],
			name: "round_entry_preferences_track_round_fk",
		}).onDelete("restrict"),
		check("round_entry_preferences_rank_check", sql`${table.rank} between 1 and 10`),
	],
);

/** Something a team uploads during a round. */
export const roundDeliverables = pgTable(
	"round_deliverables",
	{
		id: text("id").$defaultFn(() => crypto.randomUUID()).primaryKey(),
		roundId: text("round_id").notNull().references(() => rounds.id, { onDelete: "cascade" }),
		name: jsonb("name").$type<LocalizedText>().notNull(),
		filenameLabel: text("filename_label").notNull(),
		displayOrder: integer("display_order").default(0).notNull(),
		acceptedFileTypes: text("accepted_file_types").array().default(sql`'{pdf,pptx}'::text[]`).notNull(),
		maxAttempts: integer("max_attempts").default(5).notNull(),
		maxFileSize: bigint("max_file_size", { mode: "number" }),
		requiresTrack: boolean("requires_track").default(false).notNull(),
		isOpen: boolean("is_open").default(true).notNull(),
		archivedAt: timestamp("archived_at"),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		unique("round_deliverables_id_round_unique").on(table.id, table.roundId),
		index("round_deliverables_round_order_idx").on(table.roundId, table.displayOrder),
		check("round_deliverables_max_attempts_check", sql`${table.maxAttempts} between 1 and 20`),
		check("round_deliverables_file_types_check", sql`cardinality(${table.acceptedFileTypes}) >= 1`),
		check("round_deliverables_max_file_size_check", sql`${table.maxFileSize} is null or ${table.maxFileSize} > 0`),
	],
);

export const roundEntrySubmissions = pgTable(
	"round_entry_submissions",
	{
		id: text("id").$defaultFn(() => crypto.randomUUID()).primaryKey(),
		roundId: text("round_id").notNull(),
		deliverableId: text("deliverable_id").notNull(),
		entryId: text("entry_id").notNull(),
		attemptNumber: integer("attempt_number").notNull(),
		submittedByMemberId: text("submitted_by_member_id").notNull()
			.references(() => roundEntryMembers.id, { onDelete: "restrict" }),
		description: text("description").notNull(),
		objectKey: text("object_key").notNull(),
		originalFilename: text("original_filename").notNull(),
		mimeType: text("mime_type").notNull(),
		fileSize: bigint("file_size", { mode: "number" }).notNull(),
		feedback: text("feedback"),
		score: doublePrecision("score"),
		feedbackPublished: boolean("feedback_published").default(false).notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		foreignKey({
			columns: [table.deliverableId, table.roundId],
			foreignColumns: [roundDeliverables.id, roundDeliverables.roundId],
			name: "round_entry_submissions_deliverable_round_fk",
		}).onDelete("restrict"),
		foreignKey({
			columns: [table.entryId, table.roundId],
			foreignColumns: [roundEntries.id, roundEntries.roundId],
			name: "round_entry_submissions_entry_round_fk",
		}).onDelete("cascade"),
		uniqueIndex("round_entry_submissions_attempt_unique_idx")
			.on(table.deliverableId, table.entryId, table.attemptNumber),
		uniqueIndex("round_entry_submissions_object_key_unique_idx").on(table.objectKey),
		index("round_entry_submissions_deliverable_updated_idx").on(table.deliverableId, table.updatedAt),
		index("round_entry_submissions_entry_idx").on(table.entryId),
		check("round_entry_submissions_attempt_check", sql`${table.attemptNumber} >= 1`),
		check("round_entry_submissions_score_check", sql`${table.score} >= 0`),
	],
);

/** Problem statements: one per round (track_id null) and/or one per track. */
export const roundDocuments = pgTable(
	"round_documents",
	{
		id: text("id").$defaultFn(() => crypto.randomUUID()).primaryKey(),
		roundId: text("round_id").notNull().references(() => rounds.id, { onDelete: "cascade" }),
		trackId: text("track_id"),
		objectKey: text("object_key").notNull(),
		originalFilename: text("original_filename").notNull(),
		mimeType: text("mime_type").notNull(),
		fileSize: bigint("file_size", { mode: "number" }).notNull(),
		createdAt: timestamp("created_at").defaultNow().notNull(),
		updatedAt: timestamp("updated_at").defaultNow().notNull(),
	},
	(table) => [
		foreignKey({
			columns: [table.trackId, table.roundId],
			foreignColumns: [roundTracks.id, roundTracks.roundId],
			name: "round_documents_track_round_fk",
		}).onDelete("cascade"),
		uniqueIndex("round_documents_object_key_unique_idx").on(table.objectKey),
		uniqueIndex("round_documents_round_unique_idx").on(table.roundId).where(sql`${table.trackId} is null`),
		uniqueIndex("round_documents_track_unique_idx").on(table.trackId).where(sql`${table.trackId} is not null`),
		check("round_documents_file_check", sql`${table.mimeType} = 'application/pdf' and ${table.fileSize} > 0`),
	],
);
