import { sql, type AnyColumn } from "drizzle-orm";

/** The 1-based position of each row's id in the list, so one UPDATE can save a whole new order at once. */
export function positionIn(orderedIds: string[], id: AnyColumn) {
	return sql<number>`array_position(array[${sql.join(orderedIds.map((value) => sql`${value}`), sql`, `)}]::text[], ${id})`;
}
