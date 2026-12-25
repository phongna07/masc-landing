import assert from "node:assert/strict";
import { after, beforeEach, mock, test } from "node:test";
import { CopyObjectCommand, DeleteObjectCommand, HeadObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createTestDatabase } from "@masc-landing/db/test-database";
import type { Context } from "./context";
import { getEligibleBirthdateRange } from "./registration";

// A request can be repeated by a double click, a retry after a lost reply, or a stale tab. None of
// those may delete a file that an earlier request saved, or count the same upload twice.
const { client, database, reset } = await createTestDatabase();
const objects = new Map<string, { ContentLength: number; ContentType: string; ETag: string }>();
let failDatabaseAfterCommit = false;

mock.module("@masc-landing/db", { namedExports: { db: new Proxy(database, {
	get(target, property, receiver) {
		if (property !== "batch" || !failDatabaseAfterCommit) return Reflect.get(target, property, receiver);
		return async (queries: Parameters<typeof target.batch>[0]) => {
			await target.batch(queries);
			throw new Error("Connection closed before the reply arrived");
		};
	},
}) } });
mock.module("@masc-landing/env/server", { namedExports: { env: { R2_ACCOUNT_ID: "test", R2_BUCKET: "bucket" } } });
mock.module("next/cache", { namedExports: { revalidateTag: () => {} } });
mock.module("@aws-sdk/s3-request-presigner", { namedExports: {
	getSignedUrl: async (_client: unknown, command: { input: { Key: string; ContentLength: number; ContentType: string } }) => {
		// Signing an upload stands in for the browser completing it.
		const { Key, ContentLength, ContentType } = command.input;
		if (ContentLength) objects.set(Key, { ContentLength, ContentType, ETag: `"${Key}"` });
		return `https://r2.test/${Key}`;
	},
} });
mock.method(S3Client.prototype, "send", async (command: unknown) => {
	if (command instanceof HeadObjectCommand) {
		const object = objects.get(command.input.Key!);
		if (!object) throw new Error("NotFound");
		return object;
	}
	if (command instanceof CopyObjectCommand) {
		const source = decodeURIComponent(command.input.CopySource!.slice("bucket/".length));
		const object = objects.get(source);
		if (!object || object.ETag !== command.input.CopySourceIfMatch) throw new Error("PreconditionFailed");
		objects.set(command.input.Key!, object);
		return {};
	}
	if (command instanceof DeleteObjectCommand) { objects.delete(command.input.Key!); return {}; }
	throw new Error("Unexpected storage command");
});

const { adminRouter } = await import("./routers/admin");
const { registrationRouter } = await import("./routers/registration");
const { roundSubmissionRouter } = await import("./routers/round-submission");

function context(id: string): Context {
	const now = new Date();
	const session = {
		user: { id, name: id, email: `${id}@gmail.com`, emailVerified: true, createdAt: now, updatedAt: now, image: null },
		session: { id: "session", userId: id, token: "token", expiresAt: new Date(Date.now() + 60_000), createdAt: now, updatedAt: now, ipAddress: null, userAgent: null },
	};
	return { auth: null, headers: new Headers(), getSession: async () => session, getFreshSession: async () => session };
}
const admin = adminRouter.createCaller(context("admin"));
const captain = registrationRouter.createCaller(context("captain"));
const rival = registrationRouter.createCaller(context("rival"));
const submitter = roundSubmissionRouter.createCaller(context("captain"));

after(() => client.close());
beforeEach(async () => {
	await reset();
	objects.clear();
	failDatabaseAfterCommit = false;
	await client.exec(`
		INSERT INTO "user" (id, name, email, email_verified) VALUES ('admin', 'A', 'admin@gmail.com', true),
			('captain', 'C', 'captain@gmail.com', true), ('rival', 'R', 'rival@gmail.com', true);
		INSERT INTO admin_emails VALUES ('admin@gmail.com', 'developer');
		INSERT INTO round_entries (id, round_id, admission_path_id, lineage_id, team_name, captain_id, captain_phone, status)
			VALUES ('entry', '3', 'round-3-from-2', 'entry', 'Test Team', 'captain', '0123456789', 'approved');
		INSERT INTO round_entry_members (id, entry_id, round_id, is_captain, full_name, email, birth_date, university_name)
			VALUES ('c', 'entry', '3', true, 'Captain', 'captain@gmail.com', '2000-01-01', 'University');
	`);
});

async function savedFilesExist(table: "round_entry_files" | "round_entry_submissions", expected: number) {
	const { rows } = await client.query<{ object_key: string }>(`SELECT object_key FROM ${table}`);
	assert.equal(rows.length, expected);
	for (const row of rows) assert.ok(objects.has(row.object_key), `${row.object_key} was deleted`);
}

async function application(caller = captain, teammates = ["two@gmail.com", "three@gmail.com"]) {
	const birthdate = getEligibleBirthdateRange().min;
	await admin.setRoundFlag({ round: "1", flag: "admissionOpen", value: true });
	const trackRows = await client.query<{ id: string }>("SELECT id FROM round_tracks WHERE round_id = '1'");
	const trackIds = trackRows.rows.map((row) => row.id);
	if (!trackIds.length) for (const name of ["A", "B", "C"]) trackIds.push((await admin.createTrack({ round: "1", name })).id);
	const files = [];
	for (const [memberIndex, kind] of [[0, "cv"], [1, "cv"], [2, "cv"], [0, "proof"], [1, "proof"]] as const) {
		const metadata = { filename: `${kind}.pdf`, mimeType: "application/pdf", fileSize: 42 };
		files.push({ memberIndex, kind, ...metadata, uploadId: (await caller.createUploadUrl({ round: "1", kind, ...metadata })).uploadId });
	}
	const member = { birthdate, universityName: "University", phone: "0911111111", facebookProfileUrl: "facebook.com/two" };
	return {
		round: "1", teamName: "Applicants", captainFullName: "Captain", captainBirthdate: birthdate, captainPhone: "0912345678",
		captainUniversityName: "University", captainFacebookProfileUrl: "facebook.com/captain", awarenessSource: "masc_fanpage" as const,
		teammates: teammates.map((email) => ({ ...member, fullName: email, email })), preferenceIds: trackIds, files,
	};
}

test("repeating a successful registration returns the same team and keeps every file", async () => {
	const input = await application();
	const { teamId } = await captain.register(input);
	await savedFilesExist("round_entry_files", 5);
	assert.deepEqual(await captain.register(input), { teamId });
	await admin.setRoundFlag({ round: "1", flag: "admissionOpen", value: false });
	assert.deepEqual(await captain.register(input), { teamId });
	await savedFilesExist("round_entry_files", 5);
	assert.equal([...objects.keys()].filter((key) => key.startsWith("uploads-staging/")).length, 0);
});

test("two identical registrations at the same moment create one team with all its files", async () => {
	const input = await application();
	const [first, second] = await Promise.all([captain.register(input), captain.register(input)]);
	assert.deepEqual(first, second);
	await savedFilesExist("round_entry_files", 5);
	assert.equal(objects.size, 5, "the losing request removes only its own copies");
});

test("a changed registration is rejected without touching the saved files", async () => {
	const input = await application();
	await captain.register(input);
	await assert.rejects(captain.register({ ...input, teamName: "Renamed" }), { message: "EMAIL_ALREADY_REGISTERED" });
	await assert.rejects(rival.register(await application(rival)), { message: "EMAIL_ALREADY_REGISTERED" });
	await savedFilesExist("round_entry_files", 5);
});

test("files survive when the database saves a registration but its reply is lost", async () => {
	const input = await application();
	failDatabaseAfterCommit = true;
	await assert.rejects(captain.register(input));
	failDatabaseAfterCommit = false;
	await savedFilesExist("round_entry_files", 5);
	assert.ok((await captain.register(input)).teamId);
});

test("nobody can register a file that another user uploaded", async () => {
	const input = await application();
	await assert.rejects(rival.register({ ...input, teammates: input.teammates.map((member, index) => ({ ...member, email: `other${index}@gmail.com` })) }),
		{ message: "UPLOAD_NOT_FOUND" });
	assert.equal((await captain.register(input)).teamId.length > 0, true);
});

const file = { deliverableId: "round-3-submission", filename: "deck.pdf", mimeType: "application/pdf", fileSize: 42 };

test("repeating a finished submission uses one attempt and keeps the file, even after closing", async () => {
	await admin.setRoundFlag({ round: "3", flag: "submissionOpen", value: true });
	const { uploadId } = await submitter.createUploadUrl(file);
	const input = { ...file, uploadId, description: "" };
	assert.equal((await submitter.finalize(input)).attemptNumber, 1);
	assert.equal((await submitter.finalize(input)).attemptNumber, 1);
	await admin.setRoundFlag({ round: "3", flag: "submissionOpen", value: false });
	assert.equal((await submitter.finalize(input)).attemptNumber, 1);
	await savedFilesExist("round_entry_submissions", 1);
});

test("two identical submissions at the same moment use one attempt", async () => {
	await admin.setRoundFlag({ round: "3", flag: "submissionOpen", value: true });
	const { uploadId } = await submitter.createUploadUrl(file);
	const results = await Promise.all([1, 2].map(() => submitter.finalize({ ...file, uploadId, description: "" })));
	assert.deepEqual(results.map((result) => result.attemptNumber), [1, 1]);
	await savedFilesExist("round_entry_submissions", 1);
	assert.equal(objects.size, 1);
});

test("an upload that finishes after closing is refused", async () => {
	await admin.setRoundFlag({ round: "3", flag: "submissionOpen", value: true });
	const { uploadId } = await submitter.createUploadUrl(file);
	await admin.setRoundFlag({ round: "3", flag: "submissionOpen", value: false });
	await assert.rejects(submitter.finalize({ ...file, uploadId, description: "" }), { message: "ROUND_SUBMISSION_CLOSED" });
	await savedFilesExist("round_entry_submissions", 0);
});

test("admission stays closed when a round has no registration form", async () => {
	await assert.rejects(admin.setRoundFlag({ round: "3", flag: "admissionOpen", value: true }), { message: "ROUND_HAS_NO_REGISTRATION" });
	assert.equal((await admin.listRounds()).find((round) => round.id === "3")!.admissionOpen, false);
});

test("rounds and tracks save a new order in one step", async () => {
	const ids = (await admin.listRounds()).map((round) => round.id).reverse();
	await admin.roundConfig.reorderRounds({ orderedIds: ids });
	assert.deepEqual((await admin.listRounds()).map((round) => round.id), ids);
	const tracks = [];
	for (const name of ["A", "B", "C"]) tracks.push((await admin.createTrack({ round: "1", name })).id);
	await admin.reorderTracks({ round: "1", orderedIds: tracks.toReversed() });
	assert.deepEqual((await admin.listTracks({ round: "1" })).map((track) => track.name), ["C", "B", "A"]);
});

test("preferences are saved once, in order, and a failed save leaves nothing behind", async () => {
	const input = await application();
	await captain.register(input);
	await client.exec("DELETE FROM round_entry_preferences; UPDATE round_entries SET preference_submitted_at = NULL WHERE round_id = '1'");
	await client.exec("ALTER TABLE round_entry_preferences ADD CONSTRAINT zz_reject CHECK (rank < 3) NOT VALID");
	await assert.rejects(captain.submitPreferences({ round: "1", preferenceIds: input.preferenceIds }));
	const count = () => client.query<{ total: number }>("SELECT (SELECT count(*) FROM round_entry_preferences)::int + (SELECT count(*) FROM round_entries WHERE preference_submitted_at IS NOT NULL)::int AS total");
	assert.equal((await count()).rows[0]!.total, 0);
	await client.exec("ALTER TABLE round_entry_preferences DROP CONSTRAINT zz_reject");
	const ranked = input.preferenceIds.toReversed();
	await captain.submitPreferences({ round: "1", preferenceIds: ranked });
	const saved = await client.query<{ track_id: string }>("SELECT track_id FROM round_entry_preferences ORDER BY rank");
	assert.deepEqual(saved.rows.map((row) => row.track_id), ranked);
	await assert.rejects(captain.submitPreferences({ round: "1", preferenceIds: ranked }), { message: "PREFERENCES_ALREADY_SUBMITTED" });
});
