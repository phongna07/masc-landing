import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import type { SQL } from "drizzle-orm";

const migrations = new URL("./migrations/", import.meta.url);

async function runFile(client: PGlite, file: URL) {
	for (const statement of (await readFile(file, "utf8")).split("--> statement-breakpoint")) {
		if (statement.trim()) await client.exec(statement);
	}
}

export async function applyMigration(client: PGlite, tag: string) {
	await runFile(client, new URL(`${tag}.sql`, migrations));
}

/** Builds an in-memory PostgreSQL with the real schema: the original tables, then every migration in order. */
export async function createTestDatabase() {
	const client = new PGlite();
	await runFile(client, new URL("../baseline/original-tables.sql", import.meta.url));
	const journal = JSON.parse(await readFile(new URL("meta/_journal.json", migrations), "utf8")) as { entries: { tag: string }[] };
	for (const { tag } of journal.entries) await applyMigration(client, tag);

	const db = drizzle(client);
	// The production HTTP client runs a batch as one transaction.
	const database = Object.assign(db, {
		batch: (queries: { getSQL(): SQL }[]) => db.transaction(async (tx) => {
			const results = [];
			for (const query of queries) results.push(await tx.execute(query.getSQL()));
			return results;
		}),
	});

	return {
		client,
		database,
		/** Empties every table, then restores the six rounds the migrations create. */
		reset: async () => {
			const tables = await client.query<{ tablename: string }>("SELECT tablename FROM pg_tables WHERE schemaname = 'public'");
			await client.exec(`TRUNCATE ${tables.rows.map((row) => `"${row.tablename}"`).join(", ")} CASCADE`);
			await applyMigration(client, "0036_backfill_configurable_rounds");
			await applyMigration(client, "0041_backfill_round_copy");
		},
	};
}
