import { db } from "@masc-landing/db";
import { ticketOrders } from "@masc-landing/db/schema/tickets";
import { asc, gt } from "drizzle-orm";
import { ticketTransaction } from "@masc-landing/db/ticket-transaction";
import { audit } from "./core";

/** Reads every order in pages, so a large export stays within the database's response size limit. */
export async function readAllOrders(pageSize = 2000) {
	const rows = [];
	for (let lastId: string | null = null; ;) {
		const page: Awaited<ReturnType<typeof orderPage>> = await orderPage(lastId, pageSize);
		rows.push(...page);
		if (page.length < pageSize) break;
		lastId = page.at(-1)!.id;
	}
	return rows.sort((left, right) => right.created.getTime() - left.created.getTime());
}

function orderPage(afterId: string | null, limit: number) {
	return db.select({ id: ticketOrders.id, providerOrder: ticketOrders.providerOrderCode, buyerEmail: ticketOrders.buyerEmail, snapshot: ticketOrders.snapshot, referralCode: ticketOrders.referralCode, settled: ticketOrders.settledAmount, payment: ticketOrders.paymentStatus, fulfillment: ticketOrders.fulfillmentStatus, created: ticketOrders.createdAt }).from(ticketOrders)
		.where(afterId === null ? undefined : gt(ticketOrders.id, afterId)).orderBy(asc(ticketOrders.id)).limit(limit);
}

export async function exportOrders(actorId: string) {
	const rows = await readAllOrders();
	await ticketTransaction(tx => audit(tx, actorId, "ordersExported", null));
	return rows;
}
