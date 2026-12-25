import assert from "node:assert/strict";
import { after, beforeEach, mock, test } from "node:test";
import { DeleteObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { createTestDatabase } from "@masc-landing/db/test-database";
import { ticketOrders } from "@masc-landing/db/schema/tickets";

// The scheduled worker against the real schema. Payments, email and storage are replaced.
const { client, database, reset } = await createTestDatabase();
const steps = { reconcile: async () => 3, emails: async () => ({ processed: 2, runId: "run" }) };
const objects = new Map<string, Date>();
mock.module("@masc-landing/db", { namedExports: { db: database } });
mock.module("@masc-landing/env/server", { namedExports: { env: { R2_ACCOUNT_ID: "test", R2_BUCKET: "bucket" } } });
mock.module(new URL("./tickets/payments.ts", import.meta.url).href, { namedExports: { runReconciliation: () => steps.reconcile() } });
mock.module(new URL("./tickets/email.ts", import.meta.url).href, { namedExports: { runTicketEmailJobs: () => steps.emails() } });
mock.method(S3Client.prototype, "send", async (command: unknown) => {
	if (command instanceof ListObjectsV2Command) {
		return { Contents: [...objects].filter(([key]) => key.startsWith(command.input.Prefix!)).map(([Key, LastModified]) => ({ Key, LastModified })) };
	}
	if (command instanceof DeleteObjectCommand) { objects.delete(command.input.Key!); return {}; }
	throw new Error("Unexpected storage command");
});
mock.method(console, "error", () => {});
const { getWorkerHealth, getWorkerState, runWorker } = await import("./worker");
const { reconciliationDue, reconciliationPriority } = await import("./tickets/reconciliation");

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000);

after(() => client.close());
beforeEach(async () => {
	await reset();
	objects.clear();
	steps.reconcile = async () => 3;
	steps.emails = async () => ({ processed: 2, runId: "run" });
});

test("a run records its result and makes the worker healthy", async () => {
	assert.equal(await getWorkerState(), "overdue");
	const run = await runWorker();
	assert.deepEqual([run.ok, run.result.reconciled, run.result.ticketEmails, run.result.campaignEmails], [true, 3, 2, 0]);
	assert.equal(await getWorkerState(), "ok");
	await client.exec("UPDATE worker_status SET last_started_at = now() - interval '11 minutes', last_succeeded_at = now() - interval '11 minutes'");
	assert.equal(await getWorkerState(), "overdue");
});

test("one failing step does not stop the others, and repeated failure is reported", async () => {
	steps.reconcile = async () => { throw new Error("SECRET provider reply"); };
	const run = await runWorker();
	assert.deepEqual([run.ok, run.failed, run.result.ticketEmails], [false, ["reconciled"], 2]);
	const health = await getWorkerHealth();
	assert.deepEqual([health.state, health.lastFailure], ["failing", "reconciled"]);
	assert.doesNotMatch(JSON.stringify((await client.query("SELECT * FROM worker_status")).rows), /SECRET/);
	steps.reconcile = async () => 0;
	await runWorker();
	assert.deepEqual([(await getWorkerHealth()).state, (await getWorkerHealth()).lastFailure], ["ok", null]);
});

test("cleanup removes only old temporary uploads and runs at most hourly", async () => {
	objects.set("uploads-staging/user/old", hoursAgo(25));
	objects.set("uploads-staging/user/new", hoursAgo(1));
	objects.set("sales-proofs/uploads/user/old", hoursAgo(48));
	objects.set("sales-proofs/accepted", hoursAgo(1000));
	objects.set("round-3/submission.pdf", hoursAgo(1000));
	await runWorker();
	assert.deepEqual([...objects.keys()].sort(), ["round-3/submission.pdf", "sales-proofs/accepted", "uploads-staging/user/new"]);
	objects.set("uploads-staging/user/later", hoursAgo(25));
	await runWorker();
	assert.equal(objects.has("uploads-staging/user/later"), true);
});

test("cleanup keeps valid sessions and removes expired ones", async () => {
	await client.exec(`
		INSERT INTO "user" (id, name, email, email_verified) VALUES ('u', 'U', 'u@example.com', true);
		INSERT INTO session (id, token, user_id, expires_at, updated_at) VALUES ('valid', '1', 'u', now() + interval '1 day', now()),
			('recent', '2', 'u', now() - interval '1 hour', now()), ('expired', '3', 'u', now() - interval '2 days', now());
	`);
	await runWorker();
	assert.deepEqual((await client.query("SELECT id FROM session ORDER BY id")).rows, [{ id: "recent" }, { id: "valid" }]);
});

test("a buyer waiting for tickets is checked before notices and routine rechecks", async () => {
	await client.exec(`INSERT INTO "user" (id, name, email, email_verified) VALUES ('u', 'U', 'u@example.com', true)`);
	const order = (id: string, code: number, overrides: Partial<typeof ticketOrders.$inferInsert>) => ({
		id, buyerId: "u", requestKey: id, providerOrderCode: code, buyerEmail: "u@example.com", buyerName: "U", buyerPhone: "0123456789", locale: "vi" as const,
		snapshot: { packageName: "Silver", category: "normal", quantity: 1, totalPrice: 1000, currency: "VND" } as typeof ticketOrders.$inferInsert.snapshot,
		expiresAt: new Date(), nextReconcileAt: hoursAgo(1), ...overrides,
	});
	await database.insert(ticketOrders).values([
		order("routine", 1, { paymentStatus: "paid", fulfillmentStatus: "issued", nextReconcileAt: hoursAgo(9) }),
		order("notice", 2, { paymentStatus: "paid", fulfillmentStatus: "issued", reconcileRequestId: "r", nextReconcileAt: hoursAgo(5) }),
		order("waiting", 3, { paymentStatus: "pending" }),
	]);
	const rows = await database.select({ id: ticketOrders.id }).from(ticketOrders).where(reconciliationDue()).orderBy(reconciliationPriority(), ticketOrders.nextReconcileAt);
	assert.deepEqual(rows.map((row) => row.id), ["waiting", "notice", "routine"]);
	assert.equal((await getWorkerHealth()).overdueOrders, 3);
});
