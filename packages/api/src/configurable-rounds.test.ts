import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, mock, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { S3Client } from "@aws-sdk/client-s3";
import { drizzle } from "drizzle-orm/pglite";
import type { Context } from "./context";
import { getEligibleBirthdateRange } from "./registration";
import { roundSubmissionFilename } from "./submission-files";
import { submissionFileTypes } from "./rounds";

// Exercise the configurable-round migrations, queries, and tRPC middleware in isolated PostgreSQL.
// Only the external database connection and R2 transport are replaced.
type Snapshot = {
	enums: Record<string, { name: string; values: string[] }>;
	tables: Record<string, {
		name: string;
		columns: Record<string, { name: string; type: string; primaryKey: boolean; notNull: boolean; default?: string | number | boolean }>;
		uniqueConstraints: Record<string, { name: string; columns: string[] }>;
		checkConstraints: Record<string, { name: string; value: string }>;
		indexes: Record<string, { name: string; isUnique: boolean; columns: { isExpression: boolean; expression: string }[]; where?: string }>;
	}>;
};

const client = new PGlite();
const db = drizzle(client);
const database = Object.assign(db, {
	batch: (queries: { getSQL(): ReturnType<typeof import("drizzle-orm").sql> }[]) =>
		db.transaction(async (tx) => {
			const results = [];
			for (const query of queries) results.push(await tx.execute(query.getSQL()));
			return results;
		}),
});
mock.module("@masc-landing/db", { namedExports: { db: database } });
mock.module("@masc-landing/env/server", { namedExports: { env: { R2_ACCOUNT_ID: "test", R2_BUCKET: "test" } } });
mock.module("next/cache", { namedExports: { revalidateTag: () => {} } });
const signedCommands: { input: { Key?: string; ContentType?: string; ResponseContentDisposition?: string } }[] = [];
mock.module("@aws-sdk/s3-request-presigner", { namedExports: {
	getSignedUrl: async (_client: unknown, command: typeof signedCommands[number]) => {
		signedCommands.push(command);
		return "https://example.com/isolated-test-upload";
	},
} });
let objectSize = 42;
let objectMimeType = "application/pdf";
mock.method(S3Client.prototype, "send", async () => ({ ContentLength: objectSize, ContentType: objectMimeType }));
const { adminRouter } = await import("./routers/admin");
const { registrationRouter } = await import("./routers/registration");
const { roundSubmissionRouter } = await import("./routers/round-submission");
const { roundProblemStatementRouter } = await import("./routers/round-problem-statement");
const { getRoundMembership, getRoundMemberships } = await import("./registration-memberships");

function context(email = "admin@example.com", id = "admin"): Context {
	const now = new Date();
	const session = {
		user: { id, name: "Test User", email, emailVerified: true, createdAt: now, updatedAt: now, image: null },
		session: { id: "session", userId: id, token: "test-token", expiresAt: new Date(Date.now() + 60_000), createdAt: now, updatedAt: now, ipAddress: null, userAgent: null },
	};
	return { auth: null, headers: new Headers(), getSession: async () => session, getFreshSession: async () => session };
}
const admin = adminRouter.createCaller(context());
const participant = roundSubmissionRouter.createCaller(context("captain@example.com", "captain"));
const teammate = roundSubmissionRouter.createCaller(context("member@example.com", "member"));
const directory = new URL("../../db/src/migrations/", import.meta.url);

async function applyMigration(name: string) {
	for (const statement of (await readFile(new URL(name, directory), "utf8")).split("--> statement-breakpoint")) {
		if (statement.trim()) await client.exec(statement);
	}
}

before(async () => {
	// Migration history begins after the original tables were created. Reconstruct
	// that baseline from the preceding snapshot, then apply the later migrations.
	const snapshot = JSON.parse(await readFile(new URL("meta/0031_snapshot.json", directory), "utf8")) as Snapshot;
	const identifier = (value: string) => `"${value.replaceAll('"', '""')}"`;
	for (const item of Object.values(snapshot.enums)) {
		await client.exec(`CREATE TYPE ${identifier(item.name)} AS ENUM (${item.values.map(value => `'${value.replaceAll("'", "''")}'`).join(",")})`);
	}
	for (const table of Object.values(snapshot.tables)) {
		const columns = Object.values(table.columns).map((column) =>
			`${identifier(column.name)} ${column.type} ${column.primaryKey ? "PRIMARY KEY" : ""} ${column.notNull ? "NOT NULL" : ""} ${column.default !== undefined ? `DEFAULT ${column.default}` : ""}`);
		for (const constraint of Object.values(table.uniqueConstraints)) {
			columns.push(`CONSTRAINT ${identifier(constraint.name)} UNIQUE (${constraint.columns.map(identifier).join(",")})`);
		}
		for (const constraint of Object.values(table.checkConstraints)) {
			columns.push(`CONSTRAINT ${identifier(constraint.name)} CHECK (${constraint.value})`);
		}
		await client.exec(`CREATE TABLE ${identifier(table.name)} (${columns.join(",")})`);
	}
	for (const table of Object.values(snapshot.tables)) {
		for (const index of Object.values(table.indexes)) {
			const columns = index.columns.map((column) => column.isExpression ? column.expression : identifier(column.expression));
			await client.exec(`CREATE ${index.isUnique ? "UNIQUE" : ""} INDEX ${identifier(index.name)} ON ${identifier(table.name)} (${columns.join(",")}) ${index.where ? `WHERE ${index.where}` : ""}`);
		}
	}
	for (const migration of [
		"0032_skinny_mattie_franklin.sql", "0033_remarkable_lady_ursula.sql", "0034_workable_puppet_master.sql",
		"0035_configurable_rounds.sql", "0036_backfill_configurable_rounds.sql", "0037_link_round_references.sql",
		"0038_backfill_round_references.sql", "0039_finalize_round_references.sql",
		"0040_round_copy.sql", "0041_backfill_round_copy.sql",
	]) await applyMigration(migration);
});
after(() => client.close());
beforeEach(async () => {
	const tables = await client.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
	await client.exec(`TRUNCATE ${tables.rows.map(row => `"${row.tablename}"`).join(", ")} CASCADE`);
	// Re-seed the six legacy rounds exactly as the production backfill creates them.
	await applyMigration("0036_backfill_configurable_rounds.sql");
	await applyMigration("0041_backfill_round_copy.sql");
	await client.exec(`
		INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at) VALUES
			('admin', 'Admin', 'admin@example.com', true, now(), now()),
			('captain', 'Captain', 'captain@example.com', true, now(), now()),
			('member', 'Member', 'member@example.com', true, now(), now());
		INSERT INTO admin_emails VALUES ('admin@example.com', 'developer');
		INSERT INTO round_entries (id, round_id, admission_path_id, lineage_id, team_name, captain_id, captain_phone, status)
			VALUES ('three', '3', 'round-3-from-2', 'three', 'Test Team', 'captain', '0123456789', 'approved');
		INSERT INTO round_entry_members (id, entry_id, round_id, is_captain, full_name, email, birth_date, university_name) VALUES
			('c', 'three', '3', true, 'Captain', 'captain@example.com', '2000-01-01', 'University'),
			('m', 'three', '3', false, 'Member', 'member@example.com', '2001-01-01', 'University'),
			('o', 'three', '3', false, 'Other', 'other@example.com', '2002-01-01', 'University');
	`);
	objectSize = 42;
	objectMimeType = "application/pdf";
	signedCommands.length = 0;
});

async function promoteBoth() {
	const four = (await admin.promoteTeams({ sourceRound: "3", targetRound: "4", teamIds: ["three"] })).results[0]!;
	assert.equal(four.success, true);
	if (!four.success) throw new Error("Promotion failed");
	const five = (await admin.promoteTeams({ sourceRound: "4", targetRound: "5", teamIds: [four.targetTeamId] })).results[0]!;
	assert.equal(five.success, true);
	return four.targetTeamId;
}

test("the backfill seeds six ordered rounds with their admission paths and deliverables", async () => {
	const rounds = await admin.listRounds();
	assert.deepEqual(rounds.map((round) => round.id), ["0.5", "1", "2", "3", "4", "5"]);
	assert.deepEqual(rounds.map((round) => round.slug), ["round-0.5", "round-1", "round-2", "round-3", "round-4", "round-5"]);
	assert.equal(rounds[0]!.registrationKind, "open_registration");
	assert.equal(rounds[1]!.registrationKind, "application");
	assert.equal(rounds[1]!.trackMode, "ranked_preferences");
	assert.deepEqual(rounds[2]!.promotionSources.sort(), ["0.5", "1"]);
	assert.ok(rounds.every((round) => round.deliverables.length === 1));
	assert.equal(rounds[1]!.deliverables[0]!.requiresTrack, true);
});

test("sequential promotion preserves rosters, lineage, and notifications without copying submissions", async () => {
	await promoteBoth();
	const memberships = await getRoundMemberships({ id: "captain", email: "captain@example.com" });
	for (const round of ["4", "5"]) {
		const membership = memberships[round];
		assert.ok(membership);
		assert.equal(membership.team.admissionKind, "promotion");
		assert.equal(membership.team.sourceRoundId, round === "4" ? "3" : "4");
		assert.deepEqual(membership.team.members.map(member => member.fullName), ["Captain", "Member", "Other"]);
		assert.equal((await admin.listTeams({ round })).length, 1);
		assert.equal((await admin.exportTeams({ round }))[0]!.sourceRound, membership.team.sourceRoundId);
		assert.equal((await participant.current({ deliverableId: `round-${round}-submission` })).submission, null);
	}
	const lineage = await client.query("SELECT DISTINCT lineage_id FROM round_entries");
	assert.deepEqual(lineage.rows, [{ lineage_id: "three" }]);
	const announcements = await client.query("SELECT round_id FROM user_announcements WHERE user_id = 'captain' ORDER BY round_id");
	assert.deepEqual(announcements.rows, [{ round_id: "4" }, { round_id: "5" }]);
	assert.equal((await getRoundMembership({ id: "outsider", email: "outsider@example.com" }, "4")).registered, false);
});

test("promotion requires a configured path and rejects unapproved, eliminated, and duplicate teams", async () => {
	await assert.rejects(admin.promoteTeams({ sourceRound: "3", targetRound: "5", teamIds: ["three"] }),
		{ message: "PROMOTION_PATH_NOT_CONFIGURED" });
	for (const [update, reason] of [
		["status = 'pending'", "SOURCE_NOT_APPROVED"],
		["status = 'approved', is_eliminated = true", "SOURCE_ELIMINATED"],
	] as const) {
		await client.exec(`UPDATE round_entries SET ${update} WHERE id = 'three'`);
		const result = (await admin.promoteTeams({ sourceRound: "3", targetRound: "4", teamIds: ["three"] })).results[0]!;
		assert.equal(result.success, false);
		if (!result.success) assert.equal(result.reason, reason);
	}
	await client.exec("UPDATE round_entries SET is_eliminated = false WHERE id = 'three'");
	await promoteBoth();
	const again = (await admin.promoteTeams({ sourceRound: "3", targetRound: "4", teamIds: ["three"] })).results[0]!;
	assert.equal(again.success, false);
	if (!again.success) assert.equal(again.reason, "MEMBER_CONFLICT");
	assert.equal((await admin.listTeams({ round: "4" })).length, 1);
});

test("round flags are independent per round", async () => {
	await admin.setRoundFlag({ round: "4", flag: "submissionOpen", value: true });
	await admin.setRoundFlag({ round: "4", flag: "isEnded", value: true });
	await admin.setRoundFlag({ round: "4", flag: "dashboardVisible", value: false });
	const rounds = new Map((await admin.listRounds()).map((round) => [round.id, round]));
	assert.equal(rounds.get("4")!.submissionOpen, true);
	assert.equal(rounds.get("4")!.isEnded, true);
	assert.equal(rounds.get("4")!.dashboardVisible, false);
	assert.equal(rounds.get("5")!.submissionOpen, false);
	assert.equal(rounds.get("5")!.isEnded, false);
	assert.equal(rounds.get("5")!.dashboardVisible, true);
	await assert.rejects(admin.setRoundFlag({ round: "missing", flag: "isEnded", value: true }), { code: "NOT_FOUND" });
});

test("uploads enforce closure, file types, size, attempts, isolation, and published feedback", async () => {
	await promoteBoth();
	for (const round of ["4", "5"]) {
		const deliverableId = `round-${round}-submission`;
		const file = { deliverableId, filename: "original.pdf", mimeType: "application/pdf", fileSize: 42 };
		await assert.rejects(participant.createUploadUrl(file), { message: "ROUND_SUBMISSION_CLOSED" });
		await admin.setRoundFlag({ round, flag: "submissionOpen", value: true });
		await assert.rejects(participant.createUploadUrl({ ...file, filename: "bad.exe" }), { message: "UNSUPPORTED_FILE" });
		await assert.rejects(participant.createUploadUrl({ ...file, fileSize: 21 * 1024 * 1024 }), { code: "BAD_REQUEST" });
		const first = await teammate.createUploadUrl(file);
		objectSize = 43;
		await assert.rejects(teammate.finalize({ ...file, uploadId: first.uploadId, description: "" }), { message: "UPLOAD_MISMATCH" });
		objectSize = 42;
		for (let attempt = 1; attempt <= 5; attempt++) {
			const beforeAttempt = await participant.current({ deliverableId });
			assert.equal(beforeAttempt.canSubmit, true);
			assert.equal(beforeAttempt.attemptsRemaining, 6 - attempt);
			const upload = await teammate.createUploadUrl(file);
			assert.equal((await teammate.finalize({ ...file, uploadId: upload.uploadId, description: "Question" })).attemptNumber, attempt);
		}
		await assert.rejects(participant.createUploadUrl(file), { message: "ATTEMPT_LIMIT_REACHED" });
		const current = await participant.current({ deliverableId });
		assert.equal(current.attemptsUsed, 5);
		assert.equal(current.canSubmit, false);
		await assert.rejects(teammate.finalize({ ...file, uploadId: crypto.randomUUID(), description: "Sixth" }), { message: "ATTEMPT_LIMIT_REACHED" });
		const label = round === "4" ? "Mini Case Submission" : "Final Slide Presentation Submission";
		assert.equal(current.submission!.originalFilename, roundSubmissionFilename("Test Team", label, "pdf"));
		const submissions = await admin.listRoundSubmissions({ deliverableId });
		assert.equal(submissions.length, 1);
		assert.equal(submissions[0]!.attemptNumber, 5);
		const submissionId = submissions[0]!.id;
		await admin.saveRoundFeedbackDraft({ submissionId, feedback: "Draft", score: 80 });
		assert.equal((await participant.current({ deliverableId })).submission!.feedback, null);
		assert.equal((await participant.statuses())[round], "submitted");
		await admin.publishRoundFeedback({ submissionId, feedback: "Published", score: 90 });
		assert.equal((await participant.current({ deliverableId })).submission!.feedback, "Published");
		assert.equal((await participant.statuses())[round], "feedback");
	}
	await assert.rejects(participant.current({ deliverableId: "round-2-submission" }), { message: "TEAM_REQUIRED" });
});

test("deliverable settings control attempts, file types, and availability", async () => {
	await promoteBoth();
	await admin.setRoundFlag({ round: "4", flag: "submissionOpen", value: true });
	await admin.roundConfig.saveDeliverable({
		id: "round-4-submission", roundId: "4", name: { en: "Deck", vi: "Deck" }, filenameLabel: "Deck",
		acceptedFileTypes: ["pptx"], maxAttempts: 1, maxFileSizeMiB: null, requiresTrack: false, isOpen: true,
	});
	const pptx = { deliverableId: "round-4-submission", filename: "Deck.PPTX", mimeType: submissionFileTypes.pptx, fileSize: 42 };
	await assert.rejects(participant.createUploadUrl({ ...pptx, filename: "deck.pdf", mimeType: "application/pdf" }), { message: "UNSUPPORTED_FILE" });
	objectMimeType = submissionFileTypes.pptx;
	const upload = await participant.createUploadUrl(pptx);
	assert.ok(signedCommands.at(-1)!.input.Key!.endsWith(`/${upload.uploadId}/${roundSubmissionFilename("Test Team", "Deck", "pptx")}`));
	await participant.finalize({ ...pptx, uploadId: upload.uploadId, description: "" });
	await assert.rejects(participant.createUploadUrl(pptx), { message: "ATTEMPT_LIMIT_REACHED" });
	await assert.rejects(participant.createPreviewUrl({ deliverableId: "round-4-submission" }), { message: "UNSUPPORTED_PREVIEW" });
	await admin.setDeliverableOpen({ deliverableId: "round-5-submission", isOpen: false });
	await admin.setRoundFlag({ round: "5", flag: "submissionOpen", value: true });
	const closed = await participant.current({ deliverableId: "round-5-submission" });
	assert.equal(closed.isSubmissionOpen, false);
	assert.equal(closed.submissionClosedReason, "DELIVERABLE_CLOSED");
});

test("round and track problem statements follow publication and track assignment", async () => {
	await promoteBoth();
	const statements = roundProblemStatementRouter.createCaller(context());
	const memberStatements = roundProblemStatementRouter.createCaller(context("member@example.com", "member"));
	const outsider = roundProblemStatementRouter.createCaller(context("outsider@example.com", "outsider"));
	await admin.roundConfig.updateRound({ id: "4", slug: "round-4", name: { en: "Mini Case", vi: "Mini Case" },
		teamSizeMin: 3, teamSizeMax: 3, trackMode: "admin_assign", preferenceCount: 3 });
	const { id: trackId } = await admin.createTrack({ round: "4", name: "Brand" });
	for (const target of [null, trackId]) {
		const file = { round: "4", trackId: target, filename: `${target ?? "round"}.pdf`, mimeType: "application/pdf" as const, fileSize: 42 };
		const upload = await statements.createUploadUrl(file);
		await statements.replace({ ...file, uploadId: upload.uploadId });
	}
	const listed = await statements.adminList({ round: "4" });
	assert.equal(listed.roundDocument!.originalFilename, "round.pdf");
	assert.equal(listed.tracks[0]!.document!.originalFilename, `${trackId}.pdf`);
	assert.deepEqual(await memberStatements.current({ round: "4" }), { roundDocument: null, trackDocument: null });
	await admin.setRoundFlag({ round: "4", flag: "problemStatementPublished", value: true });
	let visible = await memberStatements.current({ round: "4" });
	assert.equal(visible.roundDocument!.originalFilename, "round.pdf");
	assert.equal(visible.trackDocument, null);
	const [team] = await admin.listTeams({ round: "4" });
	await admin.assignTrack({ round: "4", teamId: team!.id, trackId });
	visible = await memberStatements.current({ round: "4" });
	assert.equal(visible.trackDocument!.trackName, "Brand");
	await assert.rejects(outsider.current({ round: "4" }), { code: "FORBIDDEN" });
	await statements.remove({ round: "4", trackId: null });
	assert.equal((await memberStatements.current({ round: "4" })).roundDocument, null);
});

test("open registration follows the round form, admission switch, and email uniqueness", async () => {
	const birthdate = getEligibleBirthdateRange().min;
	const registration = registrationRouter.createCaller(context("captain@example.com", "captain"));
	const input = {
		round: "0.5", teamName: "Fresh Team", captainFullName: "Captain", captainBirthdate: birthdate,
		captainPhone: "0912345678", captainUniversityName: "University", awarenessSource: "masc_fanpage" as const,
		teammates: [
			{ fullName: "Two", email: "two@gmail.com", birthdate, universityName: "University" },
			{ fullName: "Three", email: "three@gmail.com", birthdate, universityName: "University" },
		],
	};
	await admin.setRoundFlag({ round: "0.5", flag: "admissionOpen", value: false });
	await assert.rejects(registration.register(input), { message: "ROUND_ADMISSION_CLOSED" });
	await admin.setRoundFlag({ round: "0.5", flag: "admissionOpen", value: true });
	await assert.rejects(registration.register({ ...input, awarenessSource: undefined }), { code: "BAD_REQUEST" });
	const { teamId } = await registration.register(input);
	const membership = await getRoundMembership({ id: "captain", email: "captain@example.com" }, "0.5");
	assert.ok(membership.registered);
	assert.equal(membership.team.id, teamId);
	assert.equal(membership.team.status, "pending");
	assert.equal(membership.team.admissionKind, "open_registration");
	const other = registrationRouter.createCaller(context("member@example.com", "member"));
	await assert.rejects(other.register({ ...input, teammates: [{ ...input.teammates[0]!, email: "fresh@gmail.com" }, input.teammates[1]!] }),
		{ message: "EMAIL_ALREADY_REGISTERED" });
	await admin.updateTeamStatus({ round: "0.5", teamId, status: "approved" });
	assert.equal((await admin.getTeam({ round: "0.5", teamId })).status, "approved");
});

test("applications collect CVs and preferences, then screening approves into a submitted track", async () => {
	const birthdate = getEligibleBirthdateRange().min;
	const registration = registrationRouter.createCaller(context("captain@example.com", "captain"));
	await admin.setRoundFlag({ round: "1", flag: "admissionOpen", value: true });
	const tracks = [];
	for (const name of ["Product", "Societal", "Research"]) tracks.push((await admin.createTrack({ round: "1", name })).id);
	const upload = async (memberIndex: number, kind: "cv" | "proof") => {
		const metadata = { filename: `${kind}-${memberIndex}.pdf`, mimeType: "application/pdf", fileSize: 42 };
		const { uploadId } = await registration.createUploadUrl({ round: "1", kind, ...metadata });
		return { memberIndex, kind, uploadId, ...metadata };
	};
	const files = [await upload(0, "cv"), await upload(1, "cv"), await upload(2, "cv"), await upload(0, "proof"), await upload(1, "proof")];
	const { teamId } = await registration.register({
		round: "1", teamName: "Applicants", captainFullName: "Captain", captainBirthdate: birthdate,
		captainPhone: "0912345678", captainUniversityName: "University", captainFacebookProfileUrl: "facebook.com/captain",
		awarenessSource: "masc_fanpage",
		teammates: [
			{ fullName: "Two", email: "two@gmail.com", birthdate, universityName: "University", phone: "0911111111", facebookProfileUrl: "facebook.com/two" },
			{ fullName: "Three", email: "three@gmail.com", birthdate, universityName: "University", phone: "0922222222", facebookProfileUrl: "facebook.com/three" },
		],
		preferenceIds: [tracks[1]!, tracks[0]!, tracks[2]!],
		files,
	});
	const queue = await admin.listScreeningTeams({ round: "1" });
	assert.equal(queue.length, 1);
	assert.deepEqual(queue[0]!.preferences.map((preference) => preference.name), ["Societal", "Product", "Research"]);
	assert.ok(queue[0]!.members.every((member) => member.cv));
	await assert.rejects(admin.updateTeamStatus({ round: "1", teamId, status: "approved" }), { message: "APPLICATION_DECISIONS_USE_SCREENING" });
	await assert.rejects(admin.decideScreeningTeam({ round: "1", teamId, status: "approved" }), { message: "TRACK_REQUIRED" });
	await admin.decideScreeningTeam({ round: "1", teamId, status: "approved", trackId: tracks[1]! });
	const membership = await getRoundMembership({ id: "captain", email: "captain@example.com" }, "1");
	assert.ok(membership.registered);
	assert.equal(membership.team.preferenceStatus, "assigned");
	assert.equal(membership.team.assignedTrack!.name, "Societal");
	await admin.assignTrack({ round: "1", teamId, trackId: tracks[2]! });
	await admin.setRoundFlag({ round: "1", flag: "submissionOpen", value: true });
	const current = await participant.current({ deliverableId: "round-1-submission" });
	assert.equal(current.submissionClosedReason, "TRACK_SUBMISSION_CLOSED");
	await admin.updateTrack({ id: tracks[2]!, submissionOpen: true });
	assert.equal((await participant.current({ deliverableId: "round-1-submission" })).isSubmissionOpen, true);
});

test("developers can add a round with its own promotion path and cannot delete rounds with teams", async () => {
	await promoteBoth();
	const { id } = await admin.roundConfig.createRound({
		slug: "grand-final", name: { en: "Grand Final", vi: "Chung kết" }, teamSizeMin: 2, teamSizeMax: 4,
		trackMode: "none", preferenceCount: 3,
	});
	await assert.rejects(admin.roundConfig.createRound({
		slug: "grand-final", name: { en: "Copy", vi: "Copy" }, teamSizeMin: 3, teamSizeMax: 3, trackMode: "none", preferenceCount: 3,
	}), { message: "ROUND_SLUG_EXISTS" });
	await admin.roundConfig.saveAdmissionPath({
		roundId: id, kind: "promotion", sourceRoundId: "5", autoApprove: true,
		form: { memberPhone: "off", memberFacebook: "off", cv: false, proofs: { enabled: false, maxPerMember: 10, minMembers: 0 },
			awarenessSource: false, preferences: false, gmailOnly: true, customFields: [] },
	});
	const [five] = await admin.listTeams({ round: "5" });
	const promoted = (await admin.promoteTeams({ sourceRound: "5", targetRound: id, teamIds: [five!.id] })).results[0]!;
	assert.equal(promoted.success, true);
	const configs = await admin.roundConfig.list();
	const created = configs.find((config) => config.id === id)!;
	assert.equal(created.entryCount, 1);
	assert.equal(created.deliverables.length, 1);
	assert.equal(configs.at(-1)!.id, id);
	await assert.rejects(admin.roundConfig.deleteRound({ id }), { message: "ROUND_HAS_TEAMS" });
	const { id: emptyId } = await admin.roundConfig.createRound({
		slug: "spare", name: { en: "Spare", vi: "Dự phòng" }, teamSizeMin: 3, teamSizeMax: 3, trackMode: "none", preferenceCount: 3,
	});
	await admin.roundConfig.deleteRound({ id: emptyId });
	assert.equal((await admin.roundConfig.list()).some((config) => config.id === emptyId), false);
});
