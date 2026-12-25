import assert from "node:assert/strict";
import { after, beforeEach, mock, test } from "node:test";
import { createTestDatabase } from "@masc-landing/db/test-database";
import { mailCampaigns } from "@masc-landing/db/schema/index";
import type { Context } from "./context";
import type { MailCampaignAudience } from "./mail-campaign-schema";

// Audience selection and queued sending against the real schema. Only the mail provider is replaced.
const { client, database, reset } = await createTestDatabase();
let failFor: string | null = null;
const sendMail = mock.fn(async (mail: { to: string }) => { if (mail.to === failFor) throw new Error("Provider refused the message"); });
const background: (() => unknown)[] = [];
mock.module("@masc-landing/db", { namedExports: { db: database } });
mock.module("@masc-landing/env/server", { namedExports: { env: { R2_ACCOUNT_ID: "test", R2_BUCKET: "test", MAIL_USERNAME: "masc@example.com" } } });
mock.module("next/cache", { namedExports: { revalidateTag: () => {} } });
mock.module("next/server", { namedExports: { after: (work: () => unknown) => { background.push(work); } } });
mock.module(new URL("./email/send-mail.ts", import.meta.url).href, { namedExports: { sendMail } });
const { adminRouter } = await import("./routers/admin");
const { resolveMailCampaignAudience, listMailCampaigns } = await import("./mail-campaigns");
const { runMailCampaignQueue } = await import("./mail-campaign-queue");

const now = new Date();
const session = {
	user: { id: "admin", name: "Admin", email: "admin@example.com", emailVerified: true, createdAt: now, updatedAt: now, image: null },
	session: { id: "session", userId: "admin", token: "token", expiresAt: new Date(Date.now() + 60_000), createdAt: now, updatedAt: now, ipAddress: null, userAgent: null },
};
const context: Context = { auth: null, headers: new Headers(), getSession: async () => session, getFreshSession: async () => session };
const admin = adminRouter.createCaller(context);
let tracks: string[] = [];

after(() => client.close());
beforeEach(async () => {
	await reset();
	failFor = null;
	sendMail.mock.resetCalls();
	background.length = 0;
	await client.exec(`
		INSERT INTO "user" (id, name, email, email_verified) VALUES ('admin', 'Admin', 'admin@example.com', true);
		INSERT INTO admin_emails VALUES ('admin@example.com', 'developer');
		INSERT INTO round_tracks (id, round_id, name, display_order) VALUES ('track-a', '1', 'Test A', 90), ('track-b', '1', 'Test B', 91);
	`);
	tracks = ["track-a", "track-b"];
	const path = (await client.query<{ id: string }>("SELECT id FROM round_admission_paths WHERE round_id = '1' LIMIT 1")).rows[0]!.id;
	// Team name, assigned track, whether preferences were submitted, eliminated.
	const teams: [string, string | null, boolean, boolean][] = [
		["a", tracks[0]!, true, false], ["b", tracks[1]!, true, false], ["submitted", null, true, false],
		["waiting", null, false, false], ["out", tracks[0]!, true, true],
	];
	for (const [name, track, submitted, eliminated] of teams) {
		await client.query(`INSERT INTO "user" (id, name, email, email_verified) VALUES ($1, $1, $1 || '@example.com', true)`, [name]);
		await client.query(`INSERT INTO round_entries (id, round_id, admission_path_id, lineage_id, team_name, captain_id, captain_phone, status, track_id, preference_submitted_at, is_eliminated, track_assigned_at)
			VALUES ($1, '1', $2, $1, $1, $1, '0123456789', 'approved', $3, $4, $5, $6)`, [name, path, track, submitted ? now : null, eliminated, track ? now : null]);
		for (const index of [0, 1, 2]) await client.query(`INSERT INTO round_entry_members (id, entry_id, round_id, is_captain, full_name, email, birth_date, university_name)
			VALUES ($1, $2, '1', $3, $1, $4, '2005-01-01', 'University')`, [`${name}-${index}`, name, index === 0, index === 0 ? `${name}@example.com` : `${name}${index}@example.com`]);
	}
});

const audience = (overrides: Partial<MailCampaignAudience> = {}): MailCampaignAudience => ({
	round: "1", registrationStatuses: ["approved"], eliminationFilter: "active", submissionFilter: "any",
	preferenceStatuses: ["not_submitted", "submitted", "assigned"], assignedTrackIds: [], admissionKinds: [], ...overrides,
});
const names = async (overrides: Partial<MailCampaignAudience>) =>
	(await resolveMailCampaignAudience(audience(overrides))).teams.map((team) => team.name);

async function createCampaign(overrides: Partial<MailCampaignAudience> = {}) {
	const [campaign] = await database.insert(mailCampaigns).values({ ...audience(overrides), name: "Campaign", subjectTemplate: "Hello",
		bodyTemplate: "<p>Hello</p>", createdByUserId: "admin" }).returning();
	return campaign!.id;
}

test("the audience follows status, elimination, preference and track filters", async () => {
	assert.deepEqual(await names({}), ["a", "b", "submitted", "waiting"]);
	assert.deepEqual(await names({ eliminationFilter: "eliminated" }), ["out"]);
	assert.deepEqual(await names({ eliminationFilter: "any" }), ["a", "b", "out", "submitted", "waiting"]);
	assert.deepEqual(await names({ registrationStatuses: ["rejected"] }), []);
	assert.deepEqual(await names({ preferenceStatuses: ["assigned"] }), ["a", "b"]);
	assert.deepEqual(await names({ preferenceStatuses: ["assigned"], assignedTrackIds: ["track-a"] }), ["a"]);
	// A track narrows only the assigned teams, not the other selected statuses.
	assert.deepEqual(await names({ preferenceStatuses: ["assigned", "submitted"], assignedTrackIds: ["track-b"] }), ["b", "submitted"]);
	assert.deepEqual(await names({ submissionFilter: "submitted" }), []);
	assert.equal((await names({ submissionFilter: "not_submitted" })).length, 4);
});

test("a single team is found only while it belongs to the audience", async () => {
	assert.deepEqual((await resolveMailCampaignAudience(audience(), "a")).teams.map((team) => team.id), ["a"]);
	assert.deepEqual((await resolveMailCampaignAudience(audience(), "out")).teams, []);
});

test("queued emails are sent once, and the counts follow", async () => {
	const campaignId = await createCampaign();
	assert.deepEqual(await admin.queueMailCampaignTeams({ campaignId, teamIds: ["a", "b", "waiting"] }), { queued: 3 });
	assert.deepEqual(await admin.queueMailCampaignTeams({ campaignId, teamIds: ["a"] }), { queued: 0 });
	const waiting = await admin.listMailCampaignTeams({ campaignId });
	assert.equal(waiting.queuedCount, 3);
	assert.deepEqual(waiting.teams.filter((team) => team.sendable).map((team) => team.teamName), ["submitted"]);

	assert.equal(background.length, 2);
	await Promise.all(background.map((work) => work()));
	assert.equal(sendMail.mock.callCount(), 3);
	assert.equal(await runMailCampaignQueue(1_000), 0);

	// Queueing a team that already received the email must not send it again.
	await admin.queueMailCampaignTeams({ campaignId, teamIds: ["a"] });
	await runMailCampaignQueue(5_000);
	assert.equal(sendMail.mock.callCount(), 3);
	const [summary] = await listMailCampaigns(false);
	assert.deepEqual([summary?.audienceCount, summary?.sentCount, summary?.remainingCount], [4, 3, 1]);
});

test("a refused email is shown as failed and does not stop the rest", async () => {
	const campaignId = await createCampaign();
	failFor = "a@example.com";
	await admin.queueMailCampaignTeams({ campaignId, teamIds: ["a", "b"] });
	assert.equal(await runMailCampaignQueue(5_000), 2);
	const { queuedCount, teams } = await admin.listMailCampaignTeams({ campaignId });
	assert.equal(queuedCount, 0);
	assert.equal(teams.find((team) => team.teamId === "a")?.status, "failed");
	assert.equal(teams.find((team) => team.teamId === "a")?.sendable, true);
	assert.equal(teams.find((team) => team.teamId === "b")?.status, "sent");
});

test("cancelling keeps the emails that already started, and a crashed one is recovered", async () => {
	const campaignId = await createCampaign();
	await admin.queueMailCampaignTeams({ campaignId, teamIds: ["a", "b"] });
	await client.exec("UPDATE mail_campaign_queue SET lease_until = now() + interval '5 minutes' WHERE team_id = 'a'");
	assert.deepEqual(await admin.cancelMailCampaignQueue({ campaignId }), { cancelled: 1 });
	assert.equal(await runMailCampaignQueue(1_000), 0);
	await client.exec("UPDATE mail_campaign_queue SET lease_until = now() - interval '1 second'");
	assert.equal(await runMailCampaignQueue(5_000), 1);
	assert.equal(sendMail.mock.callCount(), 1);
});

test("archived campaigns cannot be queued", async () => {
	const campaignId = await createCampaign();
	await admin.setMailCampaignArchived({ campaignId, archived: true });
	await assert.rejects(admin.queueMailCampaignTeams({ campaignId, teamIds: ["a"] }), { message: "MAIL_CAMPAIGN_ARCHIVED" });
});
