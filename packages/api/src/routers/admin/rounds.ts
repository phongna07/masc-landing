import { db } from "@masc-landing/db";
import { rounds, roundDeliverables, roundTracks, uploadLimitSettings } from "@masc-landing/db/schema/index";
import { TRPCError } from "@trpc/server";
import { and, asc, count, eq, max } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { z } from "zod";

import { getHomeCountdownSettings, homeCountdownInputSchema, HOME_COUNTDOWN_CACHE_TAG, saveHomeCountdownSettings } from "../../home-countdown-settings";
import { adminAreaProcedure, adminProcedure } from "../../index";
import { positionIn } from "../../ordering";
import { sanitizeRoundOneTrackDescription } from "../../round-one-track-description";
import { listRoundConfigs, requireRoundConfig, requireRoundRow, type RoundConfig } from "../../round-store";
import { roundFlags, type RoundFlag } from "../../rounds";
import { isUniqueViolation } from "../../storage";
import {
	getUploadLimits,
	MAX_UPLOAD_LIMIT_BYTES,
	MEBIBYTE,
	uploadLimitDatabaseKinds,
	uploadLimitKinds,
} from "../../upload-limits";
import { deliverableInput, idSchema, roundInput } from "./shared";

const overviewProcedure = adminAreaProcedure("overview");
const trackNameSchema = z.string().trim().min(1).max(160);

function adminRoundView(config: RoundConfig) {
	return {
		id: config.id,
		slug: config.slug,
		name: config.name,
		tagline: config.tagline,
		description: config.description,
		eliminationMessage: config.eliminationMessage,
		displayOrder: config.displayOrder,
		archivedAt: config.archivedAt,
		teamSizeMin: config.teamSizeMin,
		teamSizeMax: config.teamSizeMax,
		admissionOpen: config.admissionOpen,
		submissionOpen: config.submissionOpen,
		isEnded: config.isEnded,
		dashboardVisible: config.dashboardVisible,
		problemStatementPublished: config.problemStatementPublished,
		trackMode: config.trackMode,
		preferenceCount: config.preferenceCount,
		registrationKind: config.registrationPath?.kind ?? null,
		registrationForm: config.registrationPath?.form ?? null,
		promotionSources: config.admissionPaths.filter((path) => path.kind === "promotion")
			.map((path) => path.sourceRoundId!),
		tracks: config.tracks,
		deliverables: config.deliverables,
	};
}

async function minimumActiveTracks(roundId: string) {
	const round = await requireRoundRow(roundId);
	return round.trackMode === "ranked_preferences" ? round.preferenceCount : 0;
}

export const roundProcedures = {
	getHomeCountdownSettings: overviewProcedure.query(getHomeCountdownSettings),
	setHomeCountdownSettings: overviewProcedure.input(homeCountdownInputSchema).mutation(async ({ input }) => {
		const settings = await saveHomeCountdownSettings(input);
		revalidateTag(HOME_COUNTDOWN_CACHE_TAG, { expire: 0 });
		return settings;
	}),

	listRounds: overviewProcedure.query(async () => (await listRoundConfigs()).map(adminRoundView)),
	listRoundOptions: adminProcedure.query(async () => (await listRoundConfigs()).map((config) => ({
		id: config.id,
		slug: config.slug,
		name: config.name,
		trackMode: config.trackMode,
		teamSizeMax: config.teamSizeMax,
		registrationKind: config.registrationPath?.kind ?? null,
		promotionSources: config.admissionPaths.filter((path) => path.kind === "promotion").map((path) => path.sourceRoundId!),
		tracks: config.tracks.map((track) => ({ id: track.id, name: track.name, isActive: track.isActive })),
		deliverables: config.deliverables.map((deliverable) => ({
			id: deliverable.id, name: deliverable.name, filenameLabel: deliverable.filenameLabel,
			requiresTrack: deliverable.requiresTrack,
		})),
		registrationForm: config.registrationPath?.form ?? null,
	}))),
	setRoundFlag: overviewProcedure.input(roundInput.extend({
		flag: z.enum(roundFlags),
		value: z.boolean(),
	})).mutation(async ({ input }) => {
		const columns: Record<RoundFlag, keyof typeof rounds.$inferInsert> = {
			admissionOpen: "admissionOpen",
			submissionOpen: "submissionOpen",
			isEnded: "isEnded",
			dashboardVisible: "dashboardVisible",
			problemStatementPublished: "problemStatementPublished",
		};
		if (input.flag === "admissionOpen" && input.value && !(await requireRoundConfig(input.round)).registrationPath) {
			throw new TRPCError({ code: "BAD_REQUEST", message: "ROUND_HAS_NO_REGISTRATION" });
		}
		const [updated] = await db.update(rounds).set({ [columns[input.flag]]: input.value, updatedAt: new Date() })
			.where(eq(rounds.id, input.round)).returning({ id: rounds.id });
		if (!updated) throw new TRPCError({ code: "NOT_FOUND", message: "ROUND_NOT_FOUND" });
		return { round: input.round, flag: input.flag, value: input.value };
	}),
	setDeliverableOpen: overviewProcedure.input(deliverableInput.extend({ isOpen: z.boolean() })).mutation(async ({ input }) => {
		const [updated] = await db.update(roundDeliverables).set({ isOpen: input.isOpen, updatedAt: new Date() })
			.where(eq(roundDeliverables.id, input.deliverableId)).returning({ id: roundDeliverables.id });
		if (!updated) throw new TRPCError({ code: "NOT_FOUND", message: "DELIVERABLE_NOT_FOUND" });
		return { deliverableId: updated.id, isOpen: input.isOpen };
	}),

	listTracks: overviewProcedure.input(roundInput).query(({ input }) => db.select().from(roundTracks)
		.where(eq(roundTracks.roundId, input.round)).orderBy(asc(roundTracks.displayOrder), asc(roundTracks.createdAt))),
	createTrack: overviewProcedure.input(roundInput.extend({ name: trackNameSchema })).mutation(async ({ input }) => {
		await requireRoundRow(input.round);
		const [order] = await db.select({ value: max(roundTracks.displayOrder) }).from(roundTracks)
			.where(eq(roundTracks.roundId, input.round));
		try {
			const [created] = await db.insert(roundTracks).values({
				roundId: input.round, name: input.name, displayOrder: Number(order?.value ?? 0) + 1,
			}).returning({ id: roundTracks.id });
			return { id: created!.id };
		} catch (error) {
			if (isUniqueViolation(error)) throw new TRPCError({ code: "CONFLICT", message: "TRACK_NAME_EXISTS" });
			throw error;
		}
	}),
	updateTrack: overviewProcedure.input(z.object({
		id: idSchema,
		name: trackNameSchema.optional(),
		description: z.string().max(100_000).nullable().optional(),
		isActive: z.boolean().optional(),
		submissionOpen: z.boolean().optional(),
	}).refine((input) => Object.keys(input).length > 1)).mutation(async ({ input }) => {
		const [existing] = await db.select().from(roundTracks).where(eq(roundTracks.id, input.id)).limit(1);
		if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "TRACK_NOT_FOUND" });
		if (existing.isActive && input.isActive === false) {
			const [active] = await db.select({ total: count() }).from(roundTracks)
				.where(and(eq(roundTracks.roundId, existing.roundId), eq(roundTracks.isActive, true)));
			if (Number(active?.total ?? 0) <= await minimumActiveTracks(existing.roundId)) {
				throw new TRPCError({ code: "PRECONDITION_FAILED", message: "NOT_ENOUGH_ACTIVE_TRACKS" });
			}
		}
		try {
			await db.update(roundTracks).set({
				...(input.name !== undefined ? { name: input.name } : {}),
				...(input.description !== undefined
					? { description: sanitizeRoundOneTrackDescription(input.description ?? "") } : {}),
				...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
				...(input.submissionOpen !== undefined ? { submissionOpen: input.submissionOpen } : {}),
				updatedAt: new Date(),
			}).where(eq(roundTracks.id, input.id));
		} catch (error) {
			if (isUniqueViolation(error)) throw new TRPCError({ code: "CONFLICT", message: "TRACK_NAME_EXISTS" });
			throw error;
		}
		return { id: input.id };
	}),
	reorderTracks: overviewProcedure.input(roundInput.extend({
		orderedIds: z.array(idSchema).min(1).max(500),
	})).mutation(async ({ input }) => {
		const current = await db.select({ id: roundTracks.id }).from(roundTracks).where(eq(roundTracks.roundId, input.round));
		if (new Set(input.orderedIds).size !== input.orderedIds.length || current.length !== input.orderedIds.length
			|| current.some((track) => !input.orderedIds.includes(track.id))) {
			throw new TRPCError({ code: "CONFLICT", message: "TRACKS_CHANGED" });
		}
		await db.update(roundTracks).set({ displayOrder: positionIn(input.orderedIds, roundTracks.id), updatedAt: new Date() })
			.where(eq(roundTracks.roundId, input.round));
		return { success: true };
	}),
	deleteTrack: overviewProcedure.input(z.object({ id: idSchema })).mutation(async ({ input }) => {
		try {
			const [deleted] = await db.delete(roundTracks).where(eq(roundTracks.id, input.id)).returning({ id: roundTracks.id });
			if (!deleted) throw new TRPCError({ code: "NOT_FOUND", message: "TRACK_NOT_FOUND" });
		} catch (error) {
			if (error instanceof TRPCError) throw error;
			throw new TRPCError({ code: "CONFLICT", message: "TRACK_IN_USE" });
		}
		return { success: true };
	}),

	getUploadLimits: overviewProcedure.query(getUploadLimits),
	setUploadLimit: overviewProcedure.input(z.object({
		kind: z.enum(uploadLimitKinds),
		maxFileSizeMiB: z.number().int().min(1).max(MAX_UPLOAD_LIMIT_BYTES / MEBIBYTE),
	})).mutation(async ({ input }) => {
		const kind = uploadLimitDatabaseKinds[input.kind];
		await db.insert(uploadLimitSettings).values({ kind, maxFileSize: input.maxFileSizeMiB * MEBIBYTE, updatedAt: new Date() })
			.onConflictDoUpdate({
				target: uploadLimitSettings.kind,
				set: { maxFileSize: input.maxFileSizeMiB * MEBIBYTE, updatedAt: new Date() },
			});
		return getUploadLimits();
	}),
};
