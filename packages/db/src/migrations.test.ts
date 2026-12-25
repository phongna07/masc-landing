import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

import * as schema from "./schema";
import { createTestDatabase } from "./test-database";

const { generateDrizzleJson, generateMigration } = createRequire(import.meta.url)("drizzle-kit/api") as typeof import("drizzle-kit/api");

/** Describes tables, columns, constraints, indexes and enums, ignoring the order they were created in. */
async function describe(client: PGlite) {
	const { rows } = await client.query<{ item: string }>(`
		select format('column %s.%s %s null=%s default=%s', table_name, column_name,
			case when data_type in ('ARRAY', 'USER-DEFINED') then udt_name else data_type end || coalesce(datetime_precision::text, ''),
			is_nullable, column_default) as item
		from information_schema.columns where table_schema = 'public'
		union all
		select format('constraint %s.%s %s', conrelid::regclass, conname, pg_get_constraintdef(oid))
		from pg_constraint where connamespace = 'public'::regnamespace and contype <> 'n'
		union all
		select format('index %s', indexdef) from pg_indexes where schemaname = 'public'
		union all
		select format('enum %s %s', t.typname, string_agg(e.enumlabel, ',' order by e.enumsortorder))
		from pg_type t join pg_enum e on e.enumtypid = t.oid group by t.typname
		order by item`);
	return rows.map((row) => row.item);
}

test("the original tables plus every migration produce the schema in the code", async () => {
	const migrated = await createTestDatabase();
	const expected = new PGlite();
	const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
	// Some foreign keys refer to unique indexes, which Drizzle would otherwise create too late.
	const isForeignKey = (statement: string) => statement.includes("FOREIGN KEY");
	for (const statement of [...statements.filter((item) => !isForeignKey(item)), ...statements.filter(isForeignKey)]) {
		await expected.exec(statement);
	}

	const [actualItems, expectedItems] = [await describe(migrated.client), await describe(expected)];
	await Promise.all([migrated.client.close(), expected.close()]);
	const missing = expectedItems.filter((item) => !actualItems.includes(item));
	const extra = actualItems.filter((item) => !expectedItems.includes(item));
	assert.deepEqual({ missing, extra }, { missing: [], extra: [] }, "Run pnpm db:generate and commit the new migration.");
});
