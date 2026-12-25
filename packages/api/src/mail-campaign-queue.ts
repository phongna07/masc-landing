import { db } from "@masc-landing/db";
import { mailCampaignQueue } from "@masc-landing/db/schema/mail-campaigns";
import { TRPCError } from "@trpc/server";
import { and, eq, isNull, sql } from "drizzle-orm";

import { logError } from "./log";
import { findMailCampaign, sendMailCampaignTeam } from "./mail-campaigns";

const concurrency = 3;

export async function queueMailCampaignTeams(campaignId: string, teamIds: string[], requestedByUserId: string) {
	const campaign = await findMailCampaign(campaignId);
	if (campaign.archivedAt) throw new TRPCError({ code: "CONFLICT", message: "MAIL_CAMPAIGN_ARCHIVED" });
	const queued = await db.insert(mailCampaignQueue)
		.values(teamIds.map((teamId) => ({ campaignId, teamId, requestedByUserId })))
		.onConflictDoNothing().returning({ teamId: mailCampaignQueue.teamId });
	return { queued: queued.length };
}

/** Removes the emails that have not started sending yet. */
export async function cancelMailCampaignQueue(campaignId: string) {
	const cancelled = await db.delete(mailCampaignQueue).where(and(eq(mailCampaignQueue.campaignId, campaignId),
		isNull(mailCampaignQueue.leaseUntil))).returning({ teamId: mailCampaignQueue.teamId });
	return { cancelled: cancelled.length };
}

/** Takes the oldest waiting email. The lease lets another run recover it if this one crashes. */
async function claimNext() {
	const [next] = await db.update(mailCampaignQueue).set({ leaseUntil: sql`now() + interval '11 minutes'` })
		.where(sql`(${mailCampaignQueue.campaignId}, ${mailCampaignQueue.teamId}) in (
			select campaign_id, team_id from mail_campaign_queue
			where lease_until is null or lease_until < now()
			order by created_at, team_id limit 1 for update skip locked
		)`).returning({ campaignId: mailCampaignQueue.campaignId, teamId: mailCampaignQueue.teamId });
	return next ?? null;
}

/** Sends waiting campaign emails until none are left or the time is used up. Returns how many it handled. */
export async function runMailCampaignQueue(budgetMs: number) {
	const deadline = Date.now() + budgetMs;
	let handled = 0;
	const send = async () => {
		while (Date.now() < deadline) {
			const item = await claimNext();
			if (!item) return;
			try {
				await sendMailCampaignTeam(item.campaignId, item.teamId);
			} catch (error) {
				// The delivery row shows failures to the admin, who can queue the team again. An email that
				// another request already sent is reported as a conflict and needs nothing more.
				if (!(error instanceof TRPCError)) logError("campaign_email_failed", error, item);
			}
			await db.delete(mailCampaignQueue).where(and(eq(mailCampaignQueue.campaignId, item.campaignId),
				eq(mailCampaignQueue.teamId, item.teamId)));
			handled += 1;
		}
	};
	await Promise.all(Array.from({ length: concurrency }, send));
	return handled;
}

export async function queuedTeamIds(campaignId: string) {
	const rows = await db.select({ teamId: mailCampaignQueue.teamId }).from(mailCampaignQueue)
		.where(eq(mailCampaignQueue.campaignId, campaignId));
	return new Set(rows.map((row) => row.teamId));
}
