import { db } from "@masc-landing/db";
import {
	roundEntries,
	roundEntryFiles,
	roundEntryMembers,
	roundEntryPreferences,
} from "@masc-landing/db/schema/index";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { freshProtectedProcedure, protectedProcedure, router } from "../index";
import { getRoundMembership, getRoundMemberships } from "../registration-memberships";
import {
	registrationInputSchema,
	type RegistrationFile,
	validateRegistration,
} from "../registration-schema";
import { roundOneCvProofFileInfo } from "../round-one-cv-proof-files";
import { activeTracks, listPublicRounds, requireRoundConfig, type RoundConfig } from "../round-store";
import { roundIdSchema } from "../rounds";
import {
	bestEffortDelete,
	createDownloadUrl,
	createUploadUrl,
	isUniqueViolation,
	URL_EXPIRY_SECONDS,
	verifyUpload,
} from "../storage";
import { getUploadLimits, MAX_UPLOAD_LIMIT_BYTES, requireFileWithinUploadLimit } from "../upload-limits";

const uploadRequestSchema = z.object({
	round: roundIdSchema,
	kind: z.enum(["cv", "proof"]),
	filename: z.string().trim().min(1).max(255),
	mimeType: z.string().trim().min(1).max(255),
	fileSize: z.number().int().nonnegative().max(MAX_UPLOAD_LIMIT_BYTES),
});

function requireOpenRegistration(config: RoundConfig) {
	const path = config.registrationPath;
	if (!path || config.archivedAt) throw new TRPCError({ code: "FORBIDDEN", message: "ROUND_HAS_NO_REGISTRATION" });
	if (!config.admissionOpen) throw new TRPCError({ code: "FORBIDDEN", message: "ROUND_ADMISSION_CLOSED" });
	return path;
}

/** Resolves the stored MIME type and extension of a registration file, rejecting unsupported files. */
function registrationFileInfo(file: { kind: "cv" | "proof"; filename: string; mimeType: string }) {
	if (file.kind === "cv") {
		if (!file.filename.toLowerCase().endsWith(".pdf") || file.mimeType !== "application/pdf") {
			throw new TRPCError({ code: "BAD_REQUEST", message: "UNSUPPORTED_FILE" });
		}
		return { extension: "pdf", mimeType: "application/pdf" };
	}
	const info = roundOneCvProofFileInfo(file.filename, file.mimeType);
	if (!info || info.mimeType !== file.mimeType) throw new TRPCError({ code: "BAD_REQUEST", message: "UNSUPPORTED_FILE" });
	return { extension: info.extension, mimeType: info.mimeType };
}

function registrationFileKey(round: string, userId: string, file: Pick<RegistrationFile, "kind" | "uploadId">, extension: string) {
	return `round-${round}-${file.kind === "cv" ? "cvs" : "cv-proofs"}/${userId}/${file.uploadId}.${extension}`;
}

export const registrationRouter = router({
	rounds: protectedProcedure.query(listPublicRounds),
	memberships: protectedProcedure.query(({ ctx }) =>
		getRoundMemberships({ id: ctx.session.user.id, email: ctx.session.user.email })),
	current: protectedProcedure.input(z.object({ round: roundIdSchema })).query(({ ctx, input }) =>
		getRoundMembership({ id: ctx.session.user.id, email: ctx.session.user.email }, input.round)),

	createUploadUrl: freshProtectedProcedure.input(uploadRequestSchema).mutation(async ({ ctx, input }) => {
		const config = await requireRoundConfig(input.round);
		const path = requireOpenRegistration(config);
		if (input.kind === "cv" ? !path.form.cv : !path.form.proofs.enabled) {
			throw new TRPCError({ code: "BAD_REQUEST", message: "FILE_NOT_ACCEPTED" });
		}
		const info = registrationFileInfo(input);
		const limits = await getUploadLimits();
		requireFileWithinUploadLimit(input.fileSize, limits.participantCv);
		const uploadId = crypto.randomUUID();
		const uploadUrl = await createUploadUrl(
			registrationFileKey(config.id, ctx.session.user.id, { kind: input.kind, uploadId }, info.extension),
			info.mimeType, input.fileSize);
		return { uploadId, uploadUrl, expiresIn: URL_EXPIRY_SECONDS };
	}),

	register: freshProtectedProcedure.input(registrationInputSchema).mutation(async ({ ctx, input }) => {
		const config = await requireRoundConfig(input.round);
		const path = requireOpenRegistration(config);
		const userId = ctx.session.user.id;
		const files = input.files.map((file) => {
			const info = registrationFileInfo(file);
			return { ...file, mimeType: info.mimeType, key: registrationFileKey(config.id, userId, file, info.extension) };
		});
		const keys = files.map((file) => file.key);
		const fail = async (code: "BAD_REQUEST" | "CONFLICT", message: string): Promise<never> => {
			await bestEffortDelete(keys);
			throw new TRPCError({ code, message });
		};

		const result = validateRegistration(input, ctx.session.user.email, {
			form: path.form,
			teamSizeMin: config.teamSizeMin,
			teamSizeMax: config.teamSizeMax,
			collectPreferences: path.form.preferences && config.trackMode === "ranked_preferences",
			preferenceCount: config.preferenceCount,
			activeTrackIds: activeTracks(config).map((track) => track.id),
		});
		if (result.issues.length) {
			const duplicate = result.issues.includes("teammates:DUPLICATE_EMAILS");
			const proofs = result.issues.includes("proofs:INSUFFICIENT_CV_PROOFS");
			return fail("BAD_REQUEST", duplicate ? "DUPLICATE_EMAILS" : proofs ? "INSUFFICIENT_CV_PROOFS" : `INVALID_REGISTRATION:${result.issues.slice(0, 5).join(",")}`);
		}

		const limits = await getUploadLimits();
		try {
			files.forEach((file) => requireFileWithinUploadLimit(file.fileSize, limits.participantCv));
			await Promise.all(files.map((file) => verifyUpload(file.key, file.fileSize, file.mimeType)));
		} catch (error) {
			await bestEffortDelete(keys);
			throw error;
		}

		const emails = result.roster.map((member) => member.email);
		const existing = await db.select({ email: roundEntryMembers.email }).from(roundEntryMembers)
			.where(and(eq(roundEntryMembers.roundId, config.id),
				inArray(sql<string>`lower(${roundEntryMembers.email})`, emails))).limit(1);
		if (existing.length) return fail("CONFLICT", "EMAIL_ALREADY_REGISTERED");

		const entryId = crypto.randomUUID();
		const roster = result.roster.map((member, index) => ({
			id: crypto.randomUUID(), entryId, roundId: config.id, isCaptain: index === 0, ...member,
		}));
		try {
			await db.batch([
				db.insert(roundEntries).values({
					id: entryId,
					roundId: config.id,
					admissionPathId: path.id,
					lineageId: entryId,
					teamName: input.teamName,
					captainId: userId,
					captainPhone: input.captainPhone,
					status: path.autoApprove ? "approved" : "pending",
					awarenessSource: result.awarenessSource,
					awarenessSourceDetail: result.awarenessSourceDetail,
					preferenceSubmittedAt: result.preferenceIds.length ? new Date() : null,
					answers: result.teamAnswers,
				}),
				db.insert(roundEntryMembers).values(roster),
				...(files.length ? [db.insert(roundEntryFiles).values(files.map((file) => ({
					id: file.uploadId,
					entryId,
					memberId: roster[file.memberIndex]!.id,
					kind: file.kind,
					objectKey: file.key,
					originalFilename: file.filename,
					mimeType: file.mimeType,
					fileSize: file.fileSize,
				})))] : []),
				...(result.preferenceIds.length ? [db.insert(roundEntryPreferences).values(result.preferenceIds.map((trackId, index) => ({
					entryId, roundId: config.id, trackId, rank: index + 1,
				})))] : []),
			]);
		} catch (error) {
			if (isUniqueViolation(error)) return fail("CONFLICT", "EMAIL_ALREADY_REGISTERED");
			await bestEffortDelete(keys);
			throw error;
		}
		return { teamId: entryId };
	}),

	submitPreferences: freshProtectedProcedure.input(z.object({
		round: roundIdSchema,
		preferenceIds: z.array(z.string().trim().min(1).max(128)).min(1).max(10),
	})).mutation(async ({ ctx, input }) => {
		const config = await requireRoundConfig(input.round);
		if (config.trackMode !== "ranked_preferences") {
			throw new TRPCError({ code: "BAD_REQUEST", message: "ROUND_HAS_NO_PREFERENCES" });
		}
		const membership = await getRoundMembership({ id: ctx.session.user.id, email: ctx.session.user.email }, config.id);
		if (!membership.registered) throw new TRPCError({ code: "NOT_FOUND", message: "TEAM_NOT_FOUND" });
		if (membership.role !== "captain") throw new TRPCError({ code: "FORBIDDEN", message: "CAPTAIN_REQUIRED" });
		if (membership.team.preferenceStatus !== "not_submitted") {
			throw new TRPCError({ code: "CONFLICT", message: "PREFERENCES_ALREADY_SUBMITTED" });
		}
		const active = new Set(activeTracks(config).map((track) => track.id));
		if (input.preferenceIds.length !== config.preferenceCount
			|| new Set(input.preferenceIds).size !== input.preferenceIds.length) {
			throw new TRPCError({ code: "BAD_REQUEST", message: "INVALID_PREFERENCES" });
		}
		if (input.preferenceIds.some((id) => !active.has(id))) {
			throw new TRPCError({ code: "BAD_REQUEST", message: "INACTIVE_PREFERENCE" });
		}
		const [claimed] = await db.update(roundEntries).set({ preferenceSubmittedAt: new Date(), updatedAt: new Date() })
			.where(and(eq(roundEntries.id, membership.team.id), eq(roundEntries.captainId, ctx.session.user.id),
				isNull(roundEntries.preferenceSubmittedAt), isNull(roundEntries.trackId)))
			.returning({ id: roundEntries.id });
		if (!claimed) throw new TRPCError({ code: "CONFLICT", message: "PREFERENCES_ALREADY_SUBMITTED" });
		try {
			await db.insert(roundEntryPreferences).values(input.preferenceIds.map((trackId, index) => ({
				entryId: membership.team.id, roundId: config.id, trackId, rank: index + 1,
			})));
		} catch (error) {
			await db.update(roundEntries).set({ preferenceSubmittedAt: null })
				.where(and(eq(roundEntries.id, membership.team.id), isNull(roundEntries.trackId)));
			if (isUniqueViolation(error)) throw new TRPCError({ code: "CONFLICT", message: "PREFERENCES_ALREADY_SUBMITTED" });
			throw error;
		}
		return { teamId: membership.team.id, preferenceStatus: "submitted" as const };
	}),

	createMemberCvDownloadUrl: freshProtectedProcedure.input(z.object({ memberId: z.string().min(1).max(128) }))
		.mutation(async ({ ctx, input }) => {
			const [file] = await db.select({ objectKey: roundEntryFiles.objectKey, filename: roundEntryFiles.originalFilename })
				.from(roundEntryFiles)
				.innerJoin(roundEntries, eq(roundEntryFiles.entryId, roundEntries.id))
				.where(and(eq(roundEntryFiles.memberId, input.memberId), eq(roundEntryFiles.kind, "cv"),
					eq(roundEntries.captainId, ctx.session.user.id))).limit(1);
			if (!file) throw new TRPCError({ code: "FORBIDDEN", message: "CV_ACCESS_DENIED" });
			return { downloadUrl: await createDownloadUrl(file.objectKey, file.filename) };
		}),
});
