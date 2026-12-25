import { db } from "@masc-landing/db";
import { admissionTickets, giftBatches, salesLogs, ticketOrders } from "@masc-landing/db/schema/tickets";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { type AdminRole, canAccessAdminArea } from "../admin-roles";
import { searchCondition } from "../search";

const pageSize = 50;
export const entranceInfoInput = z.object({
	page: z.number().int().min(0).max(100_000).default(0),
	search: z.string().trim().max(100).default(""),
	source: z.enum(["purchased", "gifted", "sales-log"]).optional(),
});

const buyerName = sql<string | null>`coalesce(${ticketOrders.buyerName}, ${salesLogs.buyerName})`;
const buyerEmail = sql<string | null>`coalesce(${ticketOrders.buyerEmail}, ${salesLogs.buyerEmail})`;
const buyerPhone = sql<string | null>`coalesce(${ticketOrders.buyerPhone}, ${salesLogs.buyerPhone})`;
const orderCode = sql<string | null>`${ticketOrders.providerOrderCode}::text`;
const packageName = sql<string | null>`${ticketOrders.snapshot}->>'packageName'`;
const promoCode = sql<string | null>`${ticketOrders.snapshot}->'promo'->>'code'`;

// Explicitly select operational fields; admission credentials never leave this query.
const entranceFields = {
	id: admissionTickets.id, source: admissionTickets.source, category: admissionTickets.category,
	ordinal: admissionTickets.ordinal, benefits: admissionTickets.benefits, validity: admissionTickets.validity,
	createdAt: admissionTickets.createdAt, acceptedCount: admissionTickets.acceptedCount,
	recipientName: admissionTickets.recipientName, recipientPhone: admissionTickets.recipientPhone,
	buyerName, buyerPhone, orderId: ticketOrders.id, orderCode, packageName,
	orderQuantity: sql<number | null>`(${ticketOrders.snapshot}->>'quantity')::int`,
	paymentStatus: ticketOrders.paymentStatus, fulfillmentStatus: ticketOrders.fulfillmentStatus,
	paidAt: ticketOrders.paidAt, batchId: giftBatches.id, batchTitle: giftBatches.title,
	salesLogId: salesLogs.id, salesQuantity: salesLogs.quantity,
};
/** Contact, sales and internal details that checking someone in does not need. */
const ticketAdminFields = {
	recipientEmail: admissionTickets.recipientEmail, buyerEmail,
	orderPrice: sql<number | null>`(${ticketOrders.snapshot}->>'totalPrice')::int`,
	promoCode, referralCode: ticketOrders.referralCode, batchNote: giftBatches.note,
	amountReceived: salesLogs.amountReceived, issuerName: salesLogs.creatorName, issuerEmail: salesLogs.creatorEmail,
};

const seesTicketAdminFields = (role: AdminRole) => canAccessAdminArea(role, "tickets");

function entranceFilter(input: z.infer<typeof entranceInfoInput>, role: AdminRole) {
	return and(
		input.source ? eq(admissionTickets.source, input.source) : undefined,
		// Entrance staff must not be able to probe hidden fields by searching for them either.
		searchCondition(input.search, [
			admissionTickets.id, admissionTickets.recipientName, buyerName, ticketOrders.id, orderCode, packageName,
			giftBatches.id, giftBatches.title, salesLogs.id,
			...(seesTicketAdminFields(role) ? [admissionTickets.recipientEmail, buyerEmail, promoCode, ticketOrders.referralCode,
				giftBatches.note, salesLogs.creatorName, salesLogs.creatorEmail] : []),
		], [admissionTickets.recipientPhone, buyerPhone]),
	);
}

function entranceQuery(role: AdminRole) {
	const fields: typeof entranceFields & Partial<typeof ticketAdminFields> = seesTicketAdminFields(role)
		? { ...entranceFields, ...ticketAdminFields } : entranceFields;
	return db.select(fields as typeof entranceFields & typeof ticketAdminFields).from(admissionTickets)
		.leftJoin(ticketOrders, eq(admissionTickets.orderId, ticketOrders.id))
		.leftJoin(giftBatches, eq(admissionTickets.batchId, giftBatches.id))
		.leftJoin(salesLogs, eq(admissionTickets.salesLogId, salesLogs.id))
		.orderBy(desc(admissionTickets.createdAt), admissionTickets.id);
}
type EntranceRow = Awaited<ReturnType<typeof entranceQuery>>[number];
/** The ticket-admin fields are missing for entrance staff. */
export type EntranceTicket = Omit<EntranceRow, keyof typeof ticketAdminFields> & Partial<Pick<EntranceRow, keyof typeof ticketAdminFields>>;

export async function listEntranceInfo(input: z.infer<typeof entranceInfoInput>, role: AdminRole) {
	const where = entranceFilter(input, role);
	const [items, [matching], [all]] = await Promise.all([
		entranceQuery(role).where(where).limit(pageSize).offset(input.page * pageSize),
		db.select({ count: count() }).from(admissionTickets)
			.leftJoin(ticketOrders, eq(admissionTickets.orderId, ticketOrders.id))
			.leftJoin(giftBatches, eq(admissionTickets.batchId, giftBatches.id))
			.leftJoin(salesLogs, eq(admissionTickets.salesLogId, salesLogs.id)).where(where),
		db.select({ count: count() }).from(admissionTickets),
	]);
	return { items: items as EntranceTicket[], matching: matching?.count ?? 0, total: all?.count ?? 0, pageSize };
}

/** Every ticket, for the Excel export. */
export async function exportEntranceInfo(role: AdminRole): Promise<EntranceTicket[]> {
	return entranceQuery(role);
}
