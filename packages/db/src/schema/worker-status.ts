import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

const time = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/** The latest run of each background worker, so a worker that stopped can be noticed. */
export const workerStatus = pgTable("worker_status", {
	name: text("name").primaryKey(),
	lastStartedAt: time("last_started_at"),
	lastSucceededAt: time("last_succeeded_at"),
	lastFailedAt: time("last_failed_at"),
	/** Which steps failed. Never holds error messages, which can contain personal data. */
	lastFailure: text("last_failure"),
	consecutiveFailures: integer("consecutive_failures").notNull().default(0),
	lastResult: jsonb("last_result").$type<Record<string, number>>(),
	lastMaintenanceAt: time("last_maintenance_at"),
});
