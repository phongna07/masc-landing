import { and, or, type SQL, type SQLWrapper, sql } from "drizzle-orm";

export function foldText(value: string) {
	return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").toLowerCase();
}

/** The same folding in SQL, so "nguyen" finds "Nguyễn" whatever the database's locale is. */
const foldedColumns = (columns: SQLWrapper[]) => sql`lower(translate(regexp_replace(
	normalize(concat_ws(' ', ${sql.join(columns.map((column) => sql`${column}::text`), sql`, `)}), NFD),
	'[\\u0300-\\u036f]', '', 'g'), 'Đđ', 'dd'))`;

/** Every word must appear in one of the columns. Phone numbers also match without their punctuation. */
export function searchCondition(search: string, columns: SQLWrapper[], phoneColumns: SQLWrapper[] = []): SQL | undefined {
	const terms = foldText(search).split(/\s+/).filter(Boolean);
	if (!terms.length) return undefined;
	const text = foldedColumns([...columns, ...phoneColumns]);
	return and(...terms.map((term) => {
		const digits = /^[+\d().-]+$/.test(term) ? term.replace(/\D/g, "") : "";
		return or(sql`strpos(${text}, ${term}) > 0`, ...(digits ? phoneColumns.map((phone) =>
			sql`strpos(regexp_replace(${phone}, '[^0-9]', '', 'g'), ${digits}) > 0`) : []));
	}));
}
