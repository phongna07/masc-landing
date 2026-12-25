import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { Pool, neonConfig } from "@neondatabase/serverless";
import dotenv from "dotenv";
import WebSocket from "ws";

// Creates the tables that predate the recorded migrations. Run "pnpm db:migrate" afterwards.
const envPath = fileURLToPath(new URL("../../../apps/web/.env", import.meta.url));
dotenv.config({ path: envPath, quiet: true });
if (!process.env.DATABASE_URL) throw new Error(`DATABASE_URL is missing from ${envPath}`);

neonConfig.webSocketConstructor = WebSocket;
const host = new URL(process.env.DATABASE_URL).hostname;
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const client = await pool.connect();

try {
	const { rows } = await client.query("select count(*)::int as total from pg_tables where schemaname = 'public'");
	if (rows[0].total > 0) throw new Error(`${host} already has ${rows[0].total} tables. Only an empty database can be bootstrapped.`);

	const file = await readFile(new URL("../baseline/original-tables.sql", import.meta.url), "utf8");
	await client.query("begin");
	for (const statement of file.split("--> statement-breakpoint")) await client.query(statement);
	await client.query("commit");
	console.log(`Created the original tables on ${host}. Next, run pnpm db:migrate.`);
} catch (error) {
	await client.query("rollback").catch(() => undefined);
	throw error;
} finally {
	client.release();
	await pool.end();
}
