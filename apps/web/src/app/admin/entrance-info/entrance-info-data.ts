import type { AppRouter } from "@masc-landing/api/routers/index";
import type { inferRouterOutputs } from "@trpc/server";
import type { Cell, SheetData } from "write-excel-file/browser";

export type EntranceTicket = inferRouterOutputs<AppRouter>["tickets"]["entranceInfoExport"][number];
export type Translate = (key: string) => string;

export const columnGroups = {
	ticket: ["id", "source", "category", "ordinal", "benefits", "validity", "createdAt", "acceptedCount"],
	contact: ["contactName", "contactEmail", "contactPhone"],
	recipient: ["recipientName", "recipientEmail", "recipientPhone"],
	buyer: ["buyerName", "buyerEmail", "buyerPhone"],
	order: ["orderId", "orderCode", "packageName", "orderQuantity", "paymentStatus", "fulfillmentStatus", "orderPrice", "paidAt", "promoCode", "referralCode"],
	gift: ["batchId", "batchTitle", "batchNote"],
	sales: ["salesLogId", "salesQuantity", "amountReceived", "issuerName", "issuerEmail"],
} as const;
export const columnKeys = Object.values(columnGroups).flat();
export type ColumnKey = typeof columnKeys[number];
/** Entrance staff do not receive these. "contactEmail" comes from two of them. */
const ticketAdminColumns = new Set<ColumnKey>(["contactEmail", "recipientEmail", "buyerEmail", "orderPrice", "promoCode", "referralCode",
	"batchNote", "amountReceived", "issuerName", "issuerEmail"]);
export const visibleColumns = (keys: readonly ColumnKey[], seesTicketAdminColumns: boolean) =>
	keys.filter(key => seesTicketAdminColumns || !ticketAdminColumns.has(key));
export type EntranceRow = { id: string; values: Partial<Record<ColumnKey, string | number | null>> };

export function formatEntranceDate(value: string | Date | null, locale: string) {
	if (!value) return null;
	return new Intl.DateTimeFormat(locale, {
		timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit",
		hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
	}).format(new Date(value)) + " (UTC+07:00)";
}

export function entranceRows(tickets: EntranceTicket[], t: Translate, locale: string): EntranceRow[] {
	return tickets.map(ticket => ({ id: ticket.id, values: {
		...ticket,
		contactName: ticket.recipientName || ticket.buyerName,
		contactEmail: ticket.recipientEmail || ticket.buyerEmail,
		contactPhone: ticket.recipientPhone || ticket.buyerPhone,
		source: t(`sources.${ticket.source}`), category: t(`categories.${ticket.category}`),
		validity: t(`validities.${ticket.validity}`),
		benefits: ticket.benefits.map(benefit => t(`benefits.${benefit}`)).join(", "),
		paymentStatus: ticket.paymentStatus ? t(`payments.${ticket.paymentStatus}`) : null,
		fulfillmentStatus: ticket.fulfillmentStatus ? t(`fulfillments.${ticket.fulfillmentStatus}`) : null,
		createdAt: formatEntranceDate(ticket.createdAt, locale), paidAt: formatEntranceDate(ticket.paidAt, locale),
	} }));
}

export function entranceExcelData(rows: EntranceRow[], keys: readonly ColumnKey[], t: Translate): SheetData {
	return [
		keys.map(key => ({ value: t(`columns.${key}`), type: String, fontWeight: "bold", backgroundColor: "#6550ED", textColor: "#FFFFFF", wrap: true })),
		...rows.map(row => keys.map((key): Cell => {
			const value = row.values[key];
			if (value == null || value === "") return null;
			return typeof value === "number" ? { value, type: Number } : { value, type: String };
		})),
	];
}

export async function exportEntranceExcel(rows: EntranceRow[], keys: readonly ColumnKey[], t: Translate) {
	const { default: writeExcelFile } = await import("write-excel-file/browser");
	const stamp = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
	await writeExcelFile(entranceExcelData(rows, keys, t), {
		sheet: t("title"), columns: keys.map(key => ({ width: key.toLowerCase().includes("id") ? 38 : 28 })),
		stickyRowsCount: 1, stickyColumnsCount: 1, orientation: "landscape",
	}).toFile(`masc-entrance-info-${stamp}.xlsx`);
}
