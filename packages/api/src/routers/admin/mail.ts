import { db } from "@masc-landing/db";
import { mailCampaigns, roundTracks } from "@masc-landing/db/schema/index";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, sql } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";

import { adminAreaProcedure } from "../../index";
import { logError } from "../../log";
import { cancelMailCampaignQueue, queuedTeamIds, queueMailCampaignTeams, runMailCampaignQueue } from "../../mail-campaign-queue";
import {
	campaignRowToInput,
	findMailCampaign,
	listMailCampaigns,
	listMailCampaignTeams,
	mailCampaignInputSchema,
	previewMailCampaign,
	requireKnownMailCampaignTracks,
	sendMailCampaignTeam,
} from "../../mail-campaigns";
import { idSchema, roundInput } from "./shared";

const mailProcedure = adminAreaProcedure("mail");

export const mailProcedures = {
	listMailCampaigns: mailProcedure.input(z.object({ archived: z.boolean().default(false) }))
		.query(({ input }) => listMailCampaigns(input.archived)),
	getMailCampaignTrackOptions: mailProcedure.input(roundInput).query(({ input }) => db.select({
		id: roundTracks.id, name: roundTracks.name, isActive: roundTracks.isActive,
	}).from(roundTracks).where(eq(roundTracks.roundId, input.round)).orderBy(asc(roundTracks.displayOrder))),
	getMailCampaign: mailProcedure.input(z.object({ campaignId: idSchema })).query(async ({ input }) => {
		const campaign = await findMailCampaign(input.campaignId);
		return { ...campaign, input: campaignRowToInput(campaign) };
	}),
	createMailCampaign: mailProcedure.input(mailCampaignInputSchema).mutation(async ({ ctx, input }) => {
		await requireKnownMailCampaignTracks(input);
		const [campaign] = await db.insert(mailCampaigns).values({ ...input, createdByUserId: ctx.session.user.id })
			.returning({ id: mailCampaigns.id });
		return campaign!;
	}),
	updateMailCampaign: mailProcedure.input(mailCampaignInputSchema.safeExtend({ campaignId: idSchema })).mutation(async ({ input }) => {
		const { campaignId, ...changes } = input;
		await requireKnownMailCampaignTracks(changes);
		const [campaign] = await db.update(mailCampaigns).set({ ...changes, updatedAt: new Date() })
			.where(and(eq(mailCampaigns.id, campaignId), sql`${mailCampaigns.archivedAt} is null`))
			.returning({ id: mailCampaigns.id, updatedAt: mailCampaigns.updatedAt });
		if (!campaign) throw new TRPCError({ code: "CONFLICT", message: "MAIL_CAMPAIGN_ARCHIVED_OR_MISSING" });
		return campaign;
	}),
	setMailCampaignArchived: mailProcedure.input(z.object({ campaignId: idSchema, archived: z.boolean() })).mutation(async ({ input }) => {
		const [campaign] = await db.update(mailCampaigns).set({ archivedAt: input.archived ? new Date() : null, updatedAt: new Date() })
			.where(eq(mailCampaigns.id, input.campaignId))
			.returning({ id: mailCampaigns.id, archivedAt: mailCampaigns.archivedAt });
		if (!campaign) throw new TRPCError({ code: "NOT_FOUND", message: "MAIL_CAMPAIGN_NOT_FOUND" });
		return campaign;
	}),
	previewMailCampaign: mailProcedure.input(z.object({
		campaign: mailCampaignInputSchema,
		teamId: idSchema.optional(),
	})).mutation(async ({ input }) => {
		await requireKnownMailCampaignTracks(input.campaign);
		return previewMailCampaign(input.campaign, input.teamId);
	}),
	listMailCampaignTeams: mailProcedure.input(z.object({
		campaignId: idSchema,
		status: z.enum(["all", "not_sent", "failed", "sent"]).default("all"),
		search: z.string().max(200).optional(),
	})).query(async ({ input }) => {
		const [teams, queued] = await Promise.all([listMailCampaignTeams(input), queuedTeamIds(input.campaignId)]);
		return {
			queuedCount: queued.size,
			teams: teams.map((team) => ({ ...team, queued: queued.has(team.teamId), sendable: team.sendable && !queued.has(team.teamId) })),
		};
	}),
	queueMailCampaignTeams: mailProcedure.input(z.object({
		campaignId: idSchema,
		teamIds: z.array(idSchema).min(1).max(500).refine((ids) => new Set(ids).size === ids.length, "DUPLICATE_TEAM_IDS"),
	})).mutation(async ({ ctx, input }) => {
		const result = await queueMailCampaignTeams(input.campaignId, input.teamIds, ctx.session.user.id);
		// Start sending now instead of waiting for the next scheduled run, which finishes whatever is left.
		after(() => runMailCampaignQueue(240_000).catch((error) => logError("campaign_queue_failed", error)));
		return result;
	}),
	cancelMailCampaignQueue: mailProcedure.input(z.object({ campaignId: idSchema }))
		.mutation(({ input }) => cancelMailCampaignQueue(input.campaignId)),
	sendMailCampaignTeam: mailProcedure.input(z.object({ campaignId: idSchema, teamId: idSchema }))
		.mutation(({ input }) => sendMailCampaignTeam(input.campaignId, input.teamId)),
};
