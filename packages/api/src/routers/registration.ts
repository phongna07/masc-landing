import { db } from "@masc-landing/db";
import {
	roundEntries,
	roundEntryFiles,
	roundEntryMembers,
	roundEntryPreferences,
} from "@masc-landing/db/schema/index";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { freshProtectedProcedure, protectedProcedure, router } from "../index";
import { logInfo } from "../log";
import { getRoundMembership, getRoundMemberships } from "../registration-memberships";
import {
	registrationInputSchema,
	type RegistrationFile,
	validateRegistration,
} from "../registration-schema";
import { roundOneCvProofFileInfo } from "../round-one-cv-proof-files";
import { removeRosterMember } from "../roster";
import { activeTracks, listPublicRounds, requireRoundConfig, type RoundConfig } from "../round-store";
import { roundIdSchema } from "../rounds";
import {
	acceptUpload,
	bestEffortDelete,
	createDownloadUrl,
	createUploadUrl,
	isUniqueViolation,
	stagingKey,
	URL_EXPIRY_SECONDS,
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

/** Includes the entry id, which is new for every request, so requests never share an object. */
function registrationFileKey(round: string, userId: string, entryId: string, file: Pick<RegistrationFile, "kind" | "uploadId">, extension: string) {
	return `round-${round}-${file.kind === "cv" ? "cvs" : "cv-proofs"}/${userId}/${entryId}/${file.uploadId}.${extension}`;
}

/** Finds the team an identical earlier request created, so a retry succeeds instead of failing. */
async function findRepeatedRegistration(user: { id: string; email: string }, input: z.infer<typeof registrationInputSchema>) {
	const [entry] = await db.select({ id: roundEntries.id, teamName: roundEntries.teamName }).from(roundEntries)
		.where(and(eq(roundEntries.roundId, input.round), eq(roundEntries.captainId, user.id))).limit(1);
	if (!entry || entry.teamName !== input.teamName) return null;
	const [members, files] = await Promise.all([
		db.select({ email: roundEntryMembers.email }).from(roundEntryMembers).where(eq(roundEntryMembers.entryId, entry.id)),
		db.select({ id: roundEntryFiles.id }).from(roundEntryFiles).where(eq(roundEntryFiles.entryId, entry.id)),
	]);
	const same = (saved: string[], sent: string[]) => saved.length === sent.length
		&& saved.every((value) => sent.includes(value));
	const normalize = (email: string) => email.trim().toLowerCase();
	return same(members.map((member) => normalize(member.email)),
		[user.email, ...input.teammates.map((member) => member.email)].map(normalize))
		&& same(files.map((file) => file.id), input.files.map((file) => file.uploadId)) ? entry.id : null;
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
			stagingKey(ctx.session.user.id, uploadId), info.mimeType, input.fileSize);
		return { uploadId, uploadUrl, expiresIn: URL_EXPIRY_SECONDS };
	}),

	register: freshProtectedProcedure.input(registrationInputSchema).mutation(async ({ ctx, input }) => {
		const repeatedTeamId = await findRepeatedRegistration(ctx.session.user, input);
		if (repeatedTeamId) return { teamId: repeatedTeamId };
		const config = await requireRoundConfig(input.round);
		const path = requireOpenRegistration(config);
		const userId = ctx.session.user.id;
		const entryId = crypto.randomUUID();
		const files = input.files.map((file) => {
			const info = registrationFileInfo(file);
			return { ...file, mimeType: info.mimeType, staged: stagingKey(userId, file.uploadId),
				key: registrationFileKey(config.id, userId, entryId, file, info.extension) };
		});
		const keys = files.map((file) => file.key);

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
			throw new TRPCError({ code: "BAD_REQUEST", message: duplicate ? "DUPLICATE_EMAILS" : proofs ? "INSUFFICIENT_CV_PROOFS"
				: `INVALID_REGISTRATION:${result.issues.slice(0, 5).join(",")}` });
		}

		const limits = await getUploadLimits();
		for (const file of files) requireFileWithinUploadLimit(file.fileSize, limits.participantCv);

		const emails = result.roster.map((member) => member.email);
		const existing = await db.select({ email: roundEntryMembers.email }).from(roundEntryMembers)
			.where(and(eq(roundEntryMembers.roundId, config.id),
				inArray(sql<string>`lower(${roundEntryMembers.email})`, emails))).limit(1);
		if (existing.length) throw new TRPCError({ code: "CONFLICT", message: "EMAIL_ALREADY_REGISTERED" });

		const accepted = await Promise.allSettled(files.map(acceptUpload));
		const rejected = accepted.find((outcome) => outcome.status === "rejected");
		if (rejected) {
			await bestEffortDelete(keys);
			throw rejected.reason;
		}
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
			// Any other error can mean the save succeeded but its reply was lost, so the copies must stay.
			if (!isUniqueViolation(error)) throw error;
			await bestEffortDelete(keys);
			const savedTeamId = await findRepeatedRegistration(ctx.session.user, input);
			if (savedTeamId) return { teamId: savedTeamId };
			throw new TRPCError({ code: "CONFLICT", message: "EMAIL_ALREADY_REGISTERED" });
		}
		await bestEffortDelete(files.map((file) => file.staged));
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
		// One statement, so the submission time and the ranked choices are saved together or not at all.
		const saved = await db.execute(sql`
			with claimed as (
				update ${roundEntries} set preference_submitted_at = now(), updated_at = now()
				where ${roundEntries.id} = ${membership.team.id} and ${roundEntries.captainId} = ${ctx.session.user.id}
					and ${roundEntries.preferenceSubmittedAt} is null and ${roundEntries.trackId} is null
				returning id, round_id
			)
			insert into ${roundEntryPreferences} (entry_id, round_id, track_id, rank)
			select claimed.id, claimed.round_id, choice.track_id, choice.rank
			from claimed cross join (values ${sql.join(input.preferenceIds.map((trackId, index) =>
				sql`(${trackId}::text, ${index + 1}::integer)`), sql`, `)}) as choice(track_id, rank)
			returning rank
		`).catch((error: unknown) => {
			if (isUniqueViolation(error)) throw new TRPCError({ code: "CONFLICT", message: "PREFERENCES_ALREADY_SUBMITTED" });
			throw error;
		});
		if (!saved.rows.length) throw new TRPCError({ code: "CONFLICT", message: "PREFERENCES_ALREADY_SUBMITTED" });
		return { teamId: membership.team.id, preferenceStatus: "submitted" as const };
	}),

	/** Lets someone who was listed on a team without agreeing remove themselves, which frees their email for another team. */
	leaveTeam: freshProtectedProcedure.input(z.object({ round: roundIdSchema })).mutation(async ({ ctx, input }) => {
		const email = ctx.session.user.email.trim().toLowerCase();
		const [config, membership] = await Promise.all([requireRoundConfig(input.round),
			getRoundMembership({ id: ctx.session.user.id, email }, input.round)]);
		if (!membership.registered) throw new TRPCError({ code: "NOT_FOUND", message: "TEAM_NOT_FOUND" });
		if (membership.role === "captain") throw new TRPCError({ code: "BAD_REQUEST", message: "CAPTAIN_CANNOT_LEAVE" });
		if (config.isEnded) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "ROUND_ENDED" });
		const member = membership.team.members.find((candidate) => candidate.email.trim().toLowerCase() === email);
		if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "MEMBER_NOT_FOUND" });
		await removeRosterMember(membership.team.id, member.id);
		logInfo("member_left_team", { teamId: membership.team.id, round: input.round });
		return { teamId: membership.team.id };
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
