import { db } from "@masc-landing/db";
import { mailCampaignQueue } from "@masc-landing/db/schema/mail-campaigns";
import { ticketEmailJobs, ticketOrders } from "@masc-landing/db/schema/tickets";
import { workerStatus } from "@masc-landing/db/schema/worker-status";
import { and, eq, inArray, isNull, lt, or, sql } from "drizzle-orm";

import { logError } from "./log";
import { runMailCampaignQueue } from "./mail-campaign-queue";
import { deleteAbandonedUploads, deleteExpiredRows } from "./maintenance";
import { runTicketEmailJobs } from "./tickets/email";
import { runReconciliation } from "./tickets/payments";
import { reconciliationDue } from "./tickets/reconciliation";

const workerName = "main";
/** The scheduler calls every minute, so ten minutes of silence means it has stopped. */
export const workerOverdueMinutes = 10;

/** Problems with the status row are logged but never stop payments or emails from being processed. */
async function record(work: () => Promise<unknown>) {
	try { await work(); } catch (error) { logError("worker_status_failed", error); }
}

/** Reserves the hourly cleanup, so overlapping runs do not repeat it. */
async function claimMaintenance() {
	const claimed = await db.update(workerStatus).set({ lastMaintenanceAt: sql`now()` })
		.where(and(eq(workerStatus.name, workerName),
			or(isNull(workerStatus.lastMaintenanceAt), lt(workerStatus.lastMaintenanceAt, sql`now() - interval '1 hour'`))))
		.returning({ name: workerStatus.name });
	return claimed.length > 0;
}

/** Runs every background task. One failing task does not stop the others. */
export async function runWorker() {
	await record(() => db.insert(workerStatus).values({ name: workerName, lastStartedAt: sql`now()` })
		.onConflictDoUpdate({ target: workerStatus.name, set: { lastStartedAt: sql`now()` } }));

	const result: Record<string, number> = {};
	const failed: string[] = [];
	const step = async (name: string, work: () => Promise<number>) => {
		try {
			result[name] = await work();
		} catch (error) {
			failed.push(name);
			logError("worker_step_failed", error, { step: name });
		}
	};
	await step("reconciled", () => runReconciliation(8));
	await step("ticketEmails", async () => (await runTicketEmailJobs(4)).processed);
	await step("campaignEmails", () => runMailCampaignQueue(40_000));
	await step("cleanedUp", async () => await claimMaintenance()
		? await deleteExpiredRows() + await deleteAbandonedUploads() : 0);

	await record(() => db.update(workerStatus).set(failed.length
		? { lastFailedAt: sql`now()`, lastFailure: failed.join(", "), consecutiveFailures: sql`${workerStatus.consecutiveFailures} + 1`, lastResult: result }
		: { lastSucceededAt: sql`now()`, consecutiveFailures: 0, lastResult: result })
		.where(eq(workerStatus.name, workerName)));
	return { ok: failed.length === 0, failed, result };
}

export type WorkerState = "ok" | "overdue" | "failing";

/** "overdue" means no run has started recently; "failing" means it runs but does not finish its work. */
export async function getWorkerState(): Promise<WorkerState> {
	const recent = (column: typeof workerStatus.lastStartedAt | typeof workerStatus.lastSucceededAt) =>
		sql<boolean>`coalesce(${column} > now() - ${workerOverdueMinutes} * interval '1 minute', false)`;
	const [status] = await db.select({ started: recent(workerStatus.lastStartedAt), succeeded: recent(workerStatus.lastSucceededAt) })
		.from(workerStatus).where(eq(workerStatus.name, workerName));
	if (!status?.started) return "overdue";
	return status.succeeded ? "ok" : "failing";
}

/** Details for administrators: the worker's state and the work waiting for it. */
export async function getWorkerHealth() {
	const [state, [status], [orders], [emails], [campaigns]] = await Promise.all([
		getWorkerState(),
		db.select().from(workerStatus).where(eq(workerStatus.name, workerName)),
		db.select({ count: sql<number>`count(*)::int` }).from(ticketOrders)
			.where(and(reconciliationDue(), lt(ticketOrders.nextReconcileAt, sql`now() - interval '10 minutes'`))),
		db.select({ count: sql<number>`count(*)::int` }).from(ticketEmailJobs)
			.where(and(inArray(ticketEmailJobs.status, ["pending", "sending"]), lt(ticketEmailJobs.nextAttemptAt, sql`now() - interval '10 minutes'`))),
		db.select({ count: sql<number>`count(*)::int` }).from(mailCampaignQueue),
	]);
	return {
		state,
		lastSucceededAt: status?.lastSucceededAt ?? null,
		lastFailedAt: status?.lastFailedAt ?? null,
		lastFailure: state === "failing" ? status?.lastFailure ?? null : null,
		overdueOrders: orders?.count ?? 0,
		overdueEmails: emails?.count ?? 0,
		queuedCampaignEmails: campaigns?.count ?? 0,
	};
}
