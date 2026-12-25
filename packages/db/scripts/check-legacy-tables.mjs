import { fileURLToPath } from "node:url";

import { neon } from "@neondatabase/serverless";
import dotenv from "dotenv";

// Read only. Compares the old per-round tables with the round_entry_* tables that replaced them, before the
// old ones are backed up and dropped. Prints counts, never the rows themselves.
const envPath = fileURLToPath(new URL("../../../apps/web/.env", import.meta.url));
dotenv.config({ path: envPath, quiet: true });
if (!process.env.DATABASE_URL) throw new Error(`DATABASE_URL is missing from ${envPath}`);

const rounds = [1, 2, 3, 4, 5];
const legacy = {
	round_entries: ["teams", ...rounds.map((round) => `round_${round}_teams`)],
	round_entry_members: ["members", ...rounds.map((round) => `round_${round}_members`)],
	round_entry_submissions: ["round_submissions", ...rounds.map((round) => `round_${round}_submissions`)],
};
const sql = neon(process.env.DATABASE_URL);
const result = [];
for (const [current, tables] of Object.entries(legacy)) {
	for (const table of tables) {
		const [row] = await sql.query(`select count(*)::int as rows, count(*) filter (where not exists (
			select 1 from "${current}" replacement where replacement.id = old.id))::int as missing from "${table}" old`);
		result.push({ table, rows: row.rows, "not in new tables": row.missing });
	}
}
const [files] = await sql.query(`select count(*)::int as rows, count(*) filter (where not exists (
	select 1 from "round_entry_files" replacement where replacement.object_key = old.object_key))::int as missing from "round_1_member_cvs" old`);
result.push({ table: "round_1_member_cvs", rows: files.rows, "not in new tables": files.missing });

console.log(`Old tables on ${new URL(process.env.DATABASE_URL).hostname}:`);
console.table(result);
console.log("A missing row is expected if the team, member or submission was deleted after the move. Check each one before dropping.");
