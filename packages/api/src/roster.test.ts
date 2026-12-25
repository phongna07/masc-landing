import assert from "node:assert/strict";
import { after, beforeEach, mock, test } from "node:test";
import { DeleteObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { createTestDatabase } from "@masc-landing/db/test-database";
import type { Context } from "./context";

// Roster changes by administrators and by members themselves, against the real schema.
const { client, database, reset } = await createTestDatabase();
const deletedObjects: string[] = [];
mock.module("@masc-landing/db", { namedExports: { db: database } });
mock.module("@masc-landing/env/server", { namedExports: { env: { R2_ACCOUNT_ID: "test", R2_BUCKET: "bucket" } } });
mock.module("next/cache", { namedExports: { revalidateTag: () => {} } });
mock.method(console, "log", () => {});
mock.method(S3Client.prototype, "send", async (command: unknown) => {
	if (command instanceof DeleteObjectCommand) deletedObjects.push(command.input.Key!);
	return {};
});
const { adminRouter } = await import("./routers/admin");
const { registrationRouter } = await import("./routers/registration");

function context(id: string): Context {
	const now = new Date();
	const session = {
		user: { id, name: id, email: `${id}@gmail.com`, emailVerified: true, createdAt: now, updatedAt: now, image: null },
		session: { id: "session", userId: id, token: "token", expiresAt: new Date(Date.now() + 60_000), createdAt: now, updatedAt: now, ipAddress: null, userAgent: null },
	};
	return { auth: null, headers: new Headers(), getSession: async () => session, getFreshSession: async () => session };
}
const admin = adminRouter.createCaller(context("admin"));
const member = registrationRouter.createCaller(context("member"));
const team = { round: "3", teamId: "entry" };

after(() => client.close());
beforeEach(async () => {
	await reset();
	deletedObjects.length = 0;
	await client.exec(`
		INSERT INTO "user" (id, name, email, email_verified) VALUES ('admin', 'A', 'admin@gmail.com', true), ('captain', 'C', 'captain@gmail.com', true),
			('member', 'M', 'member@gmail.com', true), ('rival', 'R', 'rival@gmail.com', true);
		INSERT INTO admin_emails VALUES ('admin@gmail.com', 'developer');
		INSERT INTO round_entries (id, round_id, admission_path_id, lineage_id, team_name, captain_id, captain_phone, status) VALUES
			('entry', '3', 'round-3-from-2', 'entry', 'Đội Sao', 'captain', '0123456789', 'approved'),
			('other', '3', 'round-3-from-2', 'other', 'Rivals', 'rival', '0999999999', 'pending');
		INSERT INTO round_entry_members (id, entry_id, round_id, is_captain, full_name, email, birth_date, university_name) VALUES
			('c', 'entry', '3', true, 'Captain', 'captain@gmail.com', '2000-01-01', 'University'),
			('m', 'entry', '3', false, 'Nguyễn Văn Mẫu', 'member@gmail.com', '2000-01-01', 'University'),
			('o', 'entry', '3', false, 'Other', 'other@gmail.com', '2000-01-01', 'University'),
			('r', 'other', '3', true, 'Rival', 'rival@gmail.com', '2000-01-01', 'University');
		INSERT INTO round_entry_files (id, entry_id, member_id, kind, object_key, original_filename, mime_type, file_size)
			VALUES ('cv', 'entry', 'm', 'cv', 'cvs/member.pdf', 'cv.pdf', 'application/pdf', 10);
	`);
});
const roster = async () => (await admin.getTeam(team)).members;

test("administrators can correct a member, and the log names the fields but not the values", async () => {
	await admin.updateTeamMember({ ...team, memberId: "m", personalDetails: { fullName: "Nguyễn Văn Mới", email: "NEW@gmail.com" } });
	const updated = (await roster()).find((item) => item.id === "m");
	assert.deepEqual([updated?.fullName, updated?.email, updated?.universityName], ["Nguyễn Văn Mới", "new@gmail.com", "University"]);
	const { rows } = await client.query<{ input: unknown }>("SELECT input FROM admin_activity_logs");
	assert.deepEqual(rows[0]?.input, { ...team, memberId: "m", personalDetails: { fullName: "[REDACTED]", email: "[REDACTED]" } });
});

test("an email already used in the round is refused and nothing changes", async () => {
	await assert.rejects(admin.updateTeamMember({ ...team, memberId: "m", personalDetails: { fullName: "Changed", email: "rival@gmail.com" } }), { message: "EMAIL_ALREADY_REGISTERED" });
	assert.equal((await roster()).find((item) => item.id === "m")?.fullName, "Nguyễn Văn Mẫu");
});

test("the captain keeps their account's email, and their phone is updated for the team", async () => {
	await assert.rejects(admin.updateTeamMember({ ...team, memberId: "c", personalDetails: { email: "new@gmail.com" } }), { message: "CAPTAIN_EMAIL_FIXED" });
	await admin.updateTeamMember({ ...team, memberId: "c", personalDetails: { phone: "0987654321" } });
	assert.equal((await admin.getTeam(team)).captainPhone, "0987654321");
	await assert.rejects(admin.removeTeamMember({ ...team, memberId: "c" }), { message: "CAPTAIN_CANNOT_LEAVE" });
});

test("members are matched to their own team", async () => {
	await assert.rejects(admin.updateTeamMember({ ...team, memberId: "r", personalDetails: { fullName: "X" } }), { message: "MEMBER_NOT_FOUND" });
	await assert.rejects(admin.removeTeamMember({ ...team, memberId: "r" }), { message: "MEMBER_NOT_FOUND" });
});

test("a removed member can be replaced up to the team size", async () => {
	const replacement = { fullName: "New Member", email: "new@gmail.com", birthdate: "2005-01-01", universityName: "University", phone: null, facebookProfileUrl: null };
	await assert.rejects(admin.addTeamMember({ ...team, personalDetails: replacement }), { message: "TEAM_FULL" });
	await admin.removeTeamMember({ ...team, memberId: "m" });
	assert.deepEqual(deletedObjects, ["cvs/member.pdf"]);
	await admin.addTeamMember({ ...team, personalDetails: replacement });
	assert.deepEqual((await roster()).map((item) => item.email), ["captain@gmail.com", "new@gmail.com", "other@gmail.com"]);
});

test("someone listed on a team can leave, which frees their email", async () => {
	await member.leaveTeam({ round: "3" });
	assert.equal((await member.current({ round: "3" })).registered, false);
	assert.deepEqual(deletedObjects, ["cvs/member.pdf"]);
	await assert.rejects(member.leaveTeam({ round: "3" }), { message: "TEAM_NOT_FOUND" });
	await assert.rejects(registrationRouter.createCaller(context("captain")).leaveTeam({ round: "3" }), { message: "CAPTAIN_CANNOT_LEAVE" });
});

test("a member who submitted work, or whose round ended, cannot leave", async () => {
	await client.exec("UPDATE rounds SET is_ended = true WHERE id = '3'");
	await assert.rejects(member.leaveTeam({ round: "3" }), { message: "ROUND_ENDED" });
	await client.exec(`UPDATE rounds SET is_ended = false WHERE id = '3';
		INSERT INTO round_entry_submissions (id, round_id, deliverable_id, entry_id, attempt_number, submitted_by_member_id, description, object_key, original_filename, mime_type, file_size)
			SELECT 's', '3', id, 'entry', 1, 'm', '', 'key', 'a.pdf', 'application/pdf', 1 FROM round_deliverables WHERE round_id = '3' LIMIT 1`);
	await assert.rejects(member.leaveTeam({ round: "3" }), { message: "MEMBER_HAS_SUBMISSIONS" });
	assert.deepEqual(deletedObjects, []);
	assert.equal((await roster()).length, 3);
});

test("team search covers members, ignores accents and combines with the status filter", async () => {
	const names = async (input: { search?: string; status?: "approved" | "pending" }) => (await admin.listTeams({ round: "3", ...input })).items.map((item) => item.name);
	assert.deepEqual((await names({})).sort(), ["Rivals", "Đội Sao"].sort());
	for (const search of ["doi sao", "nguyen mau", "OTHER@gmail.com", "0123 456"]) assert.deepEqual(await names({ search }), ["Đội Sao"], search);
	assert.deepEqual(await names({ search: "doi sao", status: "pending" }), []);
	const { selectable, total } = await admin.listTeams({ round: "3" });
	assert.deepEqual([total, selectable], [2, [{ id: "entry", isEliminated: false }]]);
});

test("users are listed in pages and can be searched", async () => {
	await client.exec(`INSERT INTO "user" (id, name, email, email_verified) SELECT 'bulk' || n, 'Bulk ' || n, 'bulk' || n || '@gmail.com', true FROM generate_series(1, 60) n`);
	const pages = await Promise.all([0, 1].map((page) => admin.listUsers({ page })));
	assert.deepEqual(pages.map((page) => [page.items.length, page.total]), [[50, 64], [14, 64]]);
	const { items } = await admin.listUsers({ search: "admin@" });
	assert.deepEqual(items.map((item) => [item.id, item.role]), [["admin", "developer"]]);
});
