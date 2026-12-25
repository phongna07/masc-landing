import { db } from "@masc-landing/db";
import {
	roundAdmissionPaths,
	roundDeliverables,
	roundEntries,
	roundEntryPreferences,
	roundEntrySubmissions,
	rounds,
} from "@masc-landing/db/schema/index";
import { TRPCError } from "@trpc/server";
import { and, count, eq, inArray, isNotNull, max, ne, or } from "drizzle-orm";
import { z } from "zod";

import { adminAreaProcedure, router } from "../index";
import { positionIn } from "../ordering";
import { listRoundConfigs, requireRoundRow } from "../round-store";
import {
	admissionFormSchema,
	admissionKinds,
	localizedTextSchema,
	MAX_DELIVERABLE_ATTEMPTS,
	optionalLocalizedTextSchema,
	roundIdSchema,
	roundSlugSchema,
	submissionFileTypeKeys,
	trackModes,
} from "../rounds";
import { isUniqueViolation } from "../storage";
import { MAX_UPLOAD_LIMIT_BYTES, MEBIBYTE } from "../upload-limits";

const developerProcedure = adminAreaProcedure("roundConfig");
const idSchema = z.string().trim().min(1).max(128);

const roundFieldsSchema = z.object({
	slug: roundSlugSchema,
	name: localizedTextSchema,
	tagline: optionalLocalizedTextSchema,
	description: optionalLocalizedTextSchema,
	eliminationMessage: optionalLocalizedTextSchema,
	teamSizeMin: z.number().int().min(1).max(10),
	teamSizeMax: z.number().int().min(1).max(10),
	trackMode: z.enum(trackModes),
	preferenceCount: z.number().int().min(1).max(10),
});

const deliverableFieldsSchema = z.object({
	name: localizedTextSchema,
	filenameLabel: z.string().trim().min(1).max(80),
	acceptedFileTypes: z.array(z.enum(submissionFileTypeKeys as [string, ...string[]])).min(1)
		.refine((types) => new Set(types).size === types.length, "DUPLICATE_FILE_TYPES"),
	maxAttempts: z.number().int().min(1).max(MAX_DELIVERABLE_ATTEMPTS),
	maxFileSizeMiB: z.number().int().min(1).max(MAX_UPLOAD_LIMIT_BYTES / MEBIBYTE).nullable(),
	requiresTrack: z.boolean(),
	isOpen: z.boolean(),
});

async function entryCount(where: ReturnType<typeof eq>) {
	const [row] = await db.select({ total: count() }).from(roundEntries).where(where);
	return Number(row?.total ?? 0);
}

function conflictOnUnique(error: unknown, message: string): never {
	if (isUniqueViolation(error)) throw new TRPCError({ code: "CONFLICT", message });
	throw error;
}

function requireTeamSize(input: { teamSizeMin: number; teamSizeMax: number }) {
	if (input.teamSizeMax < input.teamSizeMin) throw new TRPCError({ code: "BAD_REQUEST", message: "INVALID_TEAM_SIZE" });
}

export const roundConfigRouter = router({
	list: developerProcedure.query(async () => {
		const [configs, counts] = await Promise.all([
			listRoundConfigs({ includeArchived: true }),
			db.select({ roundId: roundEntries.roundId, total: count() }).from(roundEntries).groupBy(roundEntries.roundId),
		]);
		const totals = new Map(counts.map((row) => [row.roundId, Number(row.total)]));
		return configs.map((config) => ({ ...config, entryCount: totals.get(config.id) ?? 0 }));
	}),

	createRound: developerProcedure.input(roundFieldsSchema).mutation(async ({ input }) => {
		requireTeamSize(input);
		const [order] = await db.select({ value: max(rounds.displayOrder) }).from(rounds);
		const id = crypto.randomUUID();
		try {
			await db.batch([
				db.insert(rounds).values({ id, ...input, displayOrder: Number(order?.value ?? 0) + 1 }),
				db.insert(roundDeliverables).values({
					roundId: id,
					name: { en: "Submission", vi: "Bài nộp" },
					filenameLabel: `${input.name.en} Submission`,
				}),
			]);
		} catch (error) {
			conflictOnUnique(error, "ROUND_SLUG_EXISTS");
		}
		return { id };
	}),

	updateRound: developerProcedure.input(roundFieldsSchema.extend({ id: roundIdSchema })).mutation(async ({ input }) => {
		requireTeamSize(input);
		const existing = await requireRoundRow(input.id);
		if (existing.trackMode !== input.trackMode && input.trackMode !== "ranked_preferences") {
			const [usage] = await db.select({ total: count() }).from(roundEntries)
				.where(and(eq(roundEntries.roundId, input.id), or(isNotNull(roundEntries.trackId),
					isNotNull(roundEntries.preferenceSubmittedAt))));
			const [preferences] = await db.select({ total: count() }).from(roundEntryPreferences)
				.where(eq(roundEntryPreferences.roundId, input.id));
			if (input.trackMode === "none" && Number(usage?.total ?? 0) > 0) {
				throw new TRPCError({ code: "CONFLICT", message: "ROUND_TRACKS_IN_USE" });
			}
			if (Number(preferences?.total ?? 0) > 0 && input.trackMode !== existing.trackMode) {
				throw new TRPCError({ code: "CONFLICT", message: "ROUND_PREFERENCES_IN_USE" });
			}
		}
		const { id, ...fields } = input;
		try {
			const now = new Date();
			if (input.trackMode === "none") {
				await db.batch([
					db.update(rounds).set({ ...fields, updatedAt: now }).where(eq(rounds.id, id)),
					db.update(roundDeliverables).set({ requiresTrack: false, updatedAt: now }).where(eq(roundDeliverables.roundId, id)),
				]);
			} else {
				await db.update(rounds).set({ ...fields, updatedAt: now }).where(eq(rounds.id, id));
			}
		} catch (error) {
			conflictOnUnique(error, "ROUND_SLUG_EXISTS");
		}
		return { id };
	}),

	reorderRounds: developerProcedure.input(z.object({ orderedIds: z.array(roundIdSchema).min(1).max(200) })).mutation(async ({ input }) => {
		const current = await db.select({ id: rounds.id }).from(rounds);
		if (new Set(input.orderedIds).size !== input.orderedIds.length || current.length !== input.orderedIds.length
			|| current.some((round) => !input.orderedIds.includes(round.id))) {
			throw new TRPCError({ code: "CONFLICT", message: "ROUNDS_CHANGED" });
		}
		await db.update(rounds).set({ displayOrder: positionIn(input.orderedIds, rounds.id), updatedAt: new Date() })
			.where(inArray(rounds.id, input.orderedIds));
		return { success: true };
	}),

	setRoundArchived: developerProcedure.input(z.object({ id: roundIdSchema, archived: z.boolean() })).mutation(async ({ input }) => {
		const [updated] = await db.update(rounds).set({
			archivedAt: input.archived ? new Date() : null,
			...(input.archived ? { admissionOpen: false, submissionOpen: false, dashboardVisible: false } : {}),
			updatedAt: new Date(),
		}).where(eq(rounds.id, input.id)).returning({ id: rounds.id });
		if (!updated) throw new TRPCError({ code: "NOT_FOUND", message: "ROUND_NOT_FOUND" });
		return { id: updated.id };
	}),

	deleteRound: developerProcedure.input(z.object({ id: roundIdSchema })).mutation(async ({ input }) => {
		if (await entryCount(eq(roundEntries.roundId, input.id))) {
			throw new TRPCError({ code: "CONFLICT", message: "ROUND_HAS_TEAMS" });
		}
		try {
			const [deleted] = await db.delete(rounds).where(eq(rounds.id, input.id)).returning({ id: rounds.id });
			if (!deleted) throw new TRPCError({ code: "NOT_FOUND", message: "ROUND_NOT_FOUND" });
		} catch (error) {
			if (error instanceof TRPCError) throw error;
			throw new TRPCError({ code: "CONFLICT", message: "ROUND_IN_USE" });
		}
		return { success: true };
	}),

	saveAdmissionPath: developerProcedure.input(z.object({
		id: idSchema.optional(),
		roundId: roundIdSchema,
		kind: z.enum(admissionKinds),
		sourceRoundId: roundIdSchema.nullable(),
		autoApprove: z.boolean(),
		form: admissionFormSchema,
	})).mutation(async ({ input }) => {
		const round = await requireRoundRow(input.roundId);
		if (input.kind === "promotion") {
			if (!input.sourceRoundId || input.sourceRoundId === input.roundId) {
				throw new TRPCError({ code: "BAD_REQUEST", message: "PROMOTION_SOURCE_REQUIRED" });
			}
			await requireRoundRow(input.sourceRoundId);
		}
		if (input.form.proofs.minMembers > round.teamSizeMax) {
			throw new TRPCError({ code: "BAD_REQUEST", message: "PROOF_MEMBERS_EXCEED_TEAM_SIZE" });
		}
		const normalizedForm = round.trackMode === "ranked_preferences" ? input.form : { ...input.form, preferences: false };
		const values = {
			roundId: input.roundId,
			kind: input.kind,
			sourceRoundId: input.kind === "promotion" ? input.sourceRoundId : null,
			autoApprove: input.kind === "promotion" ? true : input.autoApprove,
			form: input.kind === "promotion" ? {} : normalizedForm,
			updatedAt: new Date(),
		};
		try {
			if (!input.id) {
				const [created] = await db.insert(roundAdmissionPaths).values(values).returning({ id: roundAdmissionPaths.id });
				return { id: created!.id };
			}
			const [existing] = await db.select().from(roundAdmissionPaths).where(eq(roundAdmissionPaths.id, input.id)).limit(1);
			if (!existing || existing.roundId !== input.roundId) throw new TRPCError({ code: "NOT_FOUND", message: "ADMISSION_PATH_NOT_FOUND" });
			const changesIdentity = existing.kind !== input.kind || existing.sourceRoundId !== values.sourceRoundId;
			if (changesIdentity && await entryCount(eq(roundEntries.admissionPathId, existing.id))) {
				throw new TRPCError({ code: "CONFLICT", message: "ADMISSION_PATH_IN_USE" });
			}
			await db.update(roundAdmissionPaths).set(values).where(eq(roundAdmissionPaths.id, input.id));
			return { id: input.id };
		} catch (error) {
			conflictOnUnique(error, "ADMISSION_PATH_EXISTS");
		}
	}),

	deleteAdmissionPath: developerProcedure.input(z.object({ id: idSchema })).mutation(async ({ input }) => {
		if (await entryCount(eq(roundEntries.admissionPathId, input.id))) {
			throw new TRPCError({ code: "CONFLICT", message: "ADMISSION_PATH_IN_USE" });
		}
		await db.delete(roundAdmissionPaths).where(eq(roundAdmissionPaths.id, input.id));
		return { success: true };
	}),

	saveDeliverable: developerProcedure.input(deliverableFieldsSchema.extend({
		id: idSchema.optional(),
		roundId: roundIdSchema,
	})).mutation(async ({ input }) => {
		const round = await requireRoundRow(input.roundId);
		if (input.requiresTrack && round.trackMode === "none") {
			throw new TRPCError({ code: "BAD_REQUEST", message: "ROUND_HAS_NO_TRACKS" });
		}
		const { id, maxFileSizeMiB, ...fields } = input;
		const values = { ...fields, maxFileSize: maxFileSizeMiB === null ? null : maxFileSizeMiB * MEBIBYTE, updatedAt: new Date() };
		if (!id) {
			const [order] = await db.select({ value: max(roundDeliverables.displayOrder) }).from(roundDeliverables)
				.where(eq(roundDeliverables.roundId, input.roundId));
			const [created] = await db.insert(roundDeliverables).values({ ...values, displayOrder: Number(order?.value ?? -1) + 1 })
				.returning({ id: roundDeliverables.id });
			return { id: created!.id };
		}
		const [updated] = await db.update(roundDeliverables).set(values)
			.where(and(eq(roundDeliverables.id, id), eq(roundDeliverables.roundId, input.roundId)))
			.returning({ id: roundDeliverables.id });
		if (!updated) throw new TRPCError({ code: "NOT_FOUND", message: "DELIVERABLE_NOT_FOUND" });
		return { id: updated.id };
	}),

	deleteDeliverable: developerProcedure.input(z.object({ id: idSchema })).mutation(async ({ input }) => {
		const [submissions] = await db.select({ total: count() }).from(roundEntrySubmissions)
			.where(eq(roundEntrySubmissions.deliverableId, input.id));
		if (Number(submissions?.total ?? 0) > 0) {
			// Keep submissions and their feedback reachable by archiving instead of deleting.
			await db.update(roundDeliverables).set({ archivedAt: new Date(), isOpen: false, updatedAt: new Date() })
				.where(eq(roundDeliverables.id, input.id));
			return { archived: true };
		}
		try {
			await db.delete(roundDeliverables).where(eq(roundDeliverables.id, input.id));
		} catch {
			throw new TRPCError({ code: "CONFLICT", message: "DELIVERABLE_IN_USE" });
		}
		return { archived: false };
	}),

	duplicateCheck: developerProcedure.input(z.object({ slug: roundSlugSchema, excludeId: roundIdSchema.optional() }))
		.query(async ({ input }) => {
			const [row] = await db.select({ id: rounds.id }).from(rounds)
				.where(and(eq(rounds.slug, input.slug), input.excludeId ? ne(rounds.id, input.excludeId) : undefined)).limit(1);
			return { available: !row };
		}),
});

