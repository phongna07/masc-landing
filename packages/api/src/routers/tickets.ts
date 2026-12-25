import { db } from "@masc-landing/db";
import { admissionTickets, ticketAudit, ticketCheckIns, ticketPaymentEvents } from "@masc-landing/db/schema/tickets";
import { ticketTransaction } from "@masc-landing/db/ticket-transaction";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { canAccessAdminArea } from "../admin-roles";
import { adminAreaProcedure, freshProtectedProcedure, router } from "../index";
import { withSafeErrors } from "../log";
import { accessibleTicket, audit, buyerOrder, getTicketConfig, ownedOrder, rateLimit } from "../tickets/core";
import { confirmCheckIn, lookupTicket } from "../tickets/check-in";
import { entranceInfoInput, exportEntranceInfo, listEntranceInfo } from "../tickets/entrance-info";
import { checkInLogsInput, listCheckInLogs, listRecentCheckIns, recentCheckInsInput } from "../tickets/check-in-logs";
import { batchDetail, batchInput, changeTicket, createGiftBatch, enqueueDelivery, listBatches, listOrders, listReferralUsage, orderDetail, orderPageInput, pageInput, recipientInput, recordRefund, recordResolution, refundInput, setEntranceStaff, settingsInput, ticketHistory, updateRecipient, updateSettings } from "../tickets/management";
import { cancelCheckout, checkoutInput, reconcileOrder, resolveLatePayment, runReconciliation, startCheckout } from "../tickets/payments";
import { payos } from "../tickets/payos";
import { runTicketEmailJobs } from "../tickets/email";
import { emailJobsInput, listTicketEmailJobs } from "../tickets/email-jobs";
import { env } from "@masc-landing/env/server";

import { getWorkerHealth } from "../worker";
import { checkPromo, checkPromoInput, listPromos, promoInput, savePromo, updatePromoInput } from "../tickets/promos";

// Do not surface SQL/provider errors that could contain admission credentials.
const safeErrors = <T>(work: () => Promise<T>) => withSafeErrors("ticket_request_failed", work);
const buyer = freshProtectedProcedure;
const root = adminAreaProcedure("tickets");
const staff = adminAreaProcedure("checkIn");
const idInput = z.object({ id: z.uuid() });
const historyInput = idInput.extend({ page: z.number().int().min(0).max(100000).default(0) });

export const ticketsRouter = router({
	checkPromo: buyer.input(checkPromoInput).mutation(({ ctx, input }) => safeErrors(() => checkPromo(input.code, ctx.session.user.id, input.bundleQuantity))),
	promos: root.query(() => safeErrors(listPromos)),
	createPromo: root.input(promoInput).mutation(({ ctx, input }) => safeErrors(() => savePromo(input, ctx.session.user.id))),
	updatePromo: root.input(updatePromoInput).mutation(({ ctx, input }) => safeErrors(() => savePromo(input, ctx.session.user.id, true))),
	config: buyer.query(() => safeErrors(getTicketConfig)),
	checkout: buyer.input(checkoutInput).mutation(({ ctx, input }) => safeErrors(async () => buyerOrder(await startCheckout(ctx.session.user, input)))),
	mine: buyer.input(pageInput).query(({ ctx, input }) => safeErrors(async () => {
		const page = await listOrders(input, ctx.session.user.id);
		return { ...page, items: page.items.map(order => ({ ...buyerOrder(order), tickets: order.tickets })) };
	})),
	order: buyer.input(idInput).query(({ ctx, input }) => safeErrors(async () => {
		const order = await ownedOrder(input.id, ctx.session.user.id);
		const tickets = await db.select().from(admissionTickets).where(and(eq(admissionTickets.orderId, order.id), eq(admissionTickets.ownerId, ctx.session.user.id))).orderBy(admissionTickets.ordinal);
		return { order: buyerOrder(order), tickets };
	})),
	verifyOrder: buyer.input(idInput).mutation(({ ctx, input }) => safeErrors(async () => {
		await rateLimit(ctx.session.user.id, "payment-lookup", 12);
		await ownedOrder(input.id, ctx.session.user.id);
		await reconcileOrder(input.id);
	})),
	cancel: buyer.input(idInput).mutation(({ ctx, input }) => safeErrors(() => cancelCheckout(input.id, ctx.session.user.id))),
	history: buyer.input(historyInput).query(({ ctx, input }) => safeErrors(async () => {
		await accessibleTicket(input.id, ctx.session.user.id, false);
		const history = await ticketHistory(input.id, input.page);
		return { checkIns: history.checkIns.map(({ outcome, createdAt, isOverride }) => ({ outcome, createdAt, isOverride })), total: history.checkInTotal, pageSize: history.pageSize };
	})),
	entranceInfo: adminAreaProcedure("entranceInfo").input(entranceInfoInput).query(({ ctx, input }) => safeErrors(() => listEntranceInfo(input, ctx.admin.role))),
	entranceInfoExport: adminAreaProcedure("entranceInfo").query(({ ctx }) => safeErrors(() => exportEntranceInfo(ctx.admin.role))),
	workerHealth: root.query(() => safeErrors(getWorkerHealth)),
	adminConfig: root.query(() => safeErrors(getTicketConfig)),
	emailJobs: root.input(emailJobsInput).query(({ input }) => safeErrors(() => listTicketEmailJobs(input))),
	checkInLogs: root.input(checkInLogsInput).query(({ input }) => safeErrors(() => listCheckInLogs(input))),
	recentCheckIns: staff.input(recentCheckInsInput).query(({ input }) => safeErrors(() => listRecentCheckIns(input))),
	stats: root.query(() => safeErrors(async () => {
		const [tickets] = await db.select({ purchased: sql<number>`count(*) filter (where ${admissionTickets.source} = 'purchased')::int`, salesLog: sql<number>`count(*) filter (where ${admissionTickets.source} = 'sales-log')::int`, gifted: sql<number>`count(*) filter (where ${admissionTickets.source} = 'gifted')::int`, revoked: sql<number>`count(*) filter (where ${admissionTickets.validity} = 'revoked')::int` }).from(admissionTickets);
		const [admissions] = await db.select({ accepted: sql<number>`count(*) filter (where ${ticketCheckIns.outcome} = 'accepted')::int` }).from(ticketCheckIns);
		return { ...tickets!, ...admissions! };
	})),
	settings: root.input(settingsInput).mutation(({ ctx, input }) => safeErrors(() => updateSettings(input, ctx.session.user.id))),
	referrals: root.input(pageInput).query(({ input }) => safeErrors(() => listReferralUsage(input))),
	orders: root.input(orderPageInput).query(({ input }) => safeErrors(() => listOrders(input))),
	orderDetail: root.input(idInput).query(({ input }) => safeErrors(() => orderDetail(input.id))),
	batches: root.input(pageInput).query(({ input }) => safeErrors(() => listBatches(input))),
	batchDetail: root.input(idInput).query(({ input }) => safeErrors(() => batchDetail(input.id))),
	createBatch: root.input(batchInput).mutation(({ ctx, input }) => safeErrors(() => createGiftBatch(input, ctx.session.user.id))),
	recipient: root.input(recipientInput).mutation(({ ctx, input }) => safeErrors(() => updateRecipient(input, ctx.session.user.id))),
	changeTicket: root.input(z.object({ ticketId: z.uuid(), action: z.enum(["revoke", "replace"]), reason: z.string().trim().min(1).max(1000) })).mutation(({ ctx, input }) => safeErrors(() => changeTicket(input.ticketId, input.action, input.reason, ctx.session.user.id))),
	refund: root.input(refundInput).mutation(({ ctx, input }) => safeErrors(() => recordRefund(input, ctx.session.user.id))),
	deliver: root.input(z.object({ orderId: z.uuid().optional(), ticketId: z.uuid().optional(), requestKey: z.uuid() }).refine(input => Boolean(input.orderId) !== Boolean(input.ticketId))).mutation(({ ctx, input }) => safeErrors(() => enqueueDelivery(input, ctx.session.user.id))),
	adminHistory: root.input(historyInput).query(({ input }) => safeErrors(() => ticketHistory(input.id, input.page))),
	reconcile: root.input(z.object({ id: z.uuid().optional() })).mutation(({ ctx, input }) => safeErrors(async () => {
		await rateLimit(ctx.session.user.id, "admin-reconcile", 6);
		if (input.id) await reconcileOrder(input.id, true); else await runReconciliation();
		await ticketTransaction(tx => audit(tx, ctx.session.user.id, "reconciled", input.id ?? null));
	})),
	triggerEmailSending: root.mutation(({ ctx }) => safeErrors(async () => {
		await rateLimit(ctx.session.user.id, "admin-ticket-email", 6);
		const result = await runTicketEmailJobs(4);
		await ticketTransaction(tx => audit(tx, ctx.session.user.id, "emailSendingTriggered", null));
		return result;
	})),
	resolveLate: root.input(z.object({ id: z.uuid(), reason: z.string().trim().min(1).max(1000) })).mutation(({ ctx, input }) => safeErrors(() => resolveLatePayment(input.id, ctx.session.user.id, input.reason))),
	recordResolution: root.input(z.object({ id: z.uuid(), reason: z.string().trim().min(1).max(1000) })).mutation(({ ctx, input }) => safeErrors(() => recordResolution(input.id, input.reason, ctx.session.user.id))),
	setEntranceStaff: root.input(z.object({ email: z.email(), enabled: z.boolean() })).mutation(({ ctx, input }) => safeErrors(() => setEntranceStaff(input.email, input.enabled, ctx.session.user.id))),
	confirmWebhook: root.mutation(({ ctx }) => safeErrors(async () => {
		await rateLimit(ctx.session.user.id, "webhook-confirm", 2);
		const result = await payos().webhooks.confirm(new URL("/api/tickets/payos/webhook", env.TICKET_APP_URL).toString());
		await ticketTransaction(tx => audit(tx, ctx.session.user.id, "webhookConfirmed", null));
		return { webhookUrl: result.webhookUrl };
	})),
	activity: root.input(z.object({ page: z.number().int().min(0) })).query(({ input }) => safeErrors(() => db.select().from(ticketAudit).orderBy(desc(ticketAudit.createdAt)).limit(30).offset(input.page * 30))),
	alerts: root.query(() => safeErrors(() => db.select().from(ticketPaymentEvents).where(sql`${ticketPaymentEvents.outcome} in ('unmatched', 'mismatch')`).orderBy(desc(ticketPaymentEvents.createdAt)).limit(100))),
	lookup: staff.input(z.object({ code: z.string().max(120), requestKey: z.uuid() })).mutation(({ ctx, input }) => safeErrors(() => lookupTicket(ctx.session.user.id, input.code, input.requestKey))),
	checkIn: staff.input(z.object({ ticketId: z.uuid(), credentialVersion: z.number().int().positive(), requestKey: z.uuid(), overrideReason: z.string().trim().min(1).max(1000).optional() })).mutation(({ ctx, input }) => safeErrors(() => confirmCheckIn(input, ctx.session.user.id, canAccessAdminArea(ctx.admin.role, "tickets")))),
});
