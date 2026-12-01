import { db } from "@masc-landing/db";
import {
	adminActivityLogs,
	adminEmails,
	mailCampaigns,
	pdfExportJobs,
	roundAdmissionPaths,
	roundDeliverables,
	roundEntries,
	roundEntryFiles,
	roundEntryMembers,
	roundEntrySubmissions,
	rounds,
	roundTracks,
	uploadLimitSettings,
	user,
	userAnnouncements,
} from "@masc-landing/db/schema/index";
import { env } from "@masc-landing/env/server";
import { TRPCError } from "@trpc/server";
import { and, asc, count, desc, eq, gt, inArray, isNotNull, lt, max, notInArray, or, sql } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { z } from "zod";

import { getHomeCountdownSettings, homeCountdownInputSchema, HOME_COUNTDOWN_CACHE_TAG, saveHomeCountdownSettings } from "../home-countdown-settings";
import { adminAreaProcedure, adminProcedure, router } from "../index";
import {
	campaignRowToInput,
	findMailCampaign,
	listMailCampaigns,
	listMailCampaignTeams,
	mailCampaignInputSchema,
	previewMailCampaign,
	requireKnownMailCampaignTracks,
	sendMailCampaignTeam,
} from "../mail-campaigns";
import { awarenessSources, type AwarenessSource } from "../registration-schema";
import { loadEntries, loadRosters, requireEntry } from "../round-entries";
import { sanitizeRoundOneTrackDescription } from "../round-one-track-description";
import { activeTracks, listRoundConfigs, requireDeliverable, requireRoundConfig, requireRoundRow, type RoundConfig, usesTracks } from "../round-store";
import { roundFlags, roundIdSchema, type RoundFlag } from "../rounds";
import { roundSubmissionArchiveFilename } from "../submission-files";
import { createDownloadUrl, isUniqueViolation } from "../storage";
import {
	getUploadLimits,
	MAX_UPLOAD_LIMIT_BYTES,
	MEBIBYTE,
	uploadLimitDatabaseKinds,
	uploadLimitKinds,
} from "../upload-limits";

import { adminManagementRouter } from "./admin-management";
import { roundConfigRouter } from "./round-config";

const overviewProcedure = adminAreaProcedure("overview");
const usersProcedure = adminAreaProcedure("users");
const teamsProcedure = adminAreaProcedure("teams");
const mailProcedure = adminAreaProcedure("mail");
const roundsProcedure = adminAreaProcedure("rounds");
const screeningProcedure = adminAreaProcedure("screening");
const activityLogsProcedure = adminAreaProcedure("activityLogs");
const activityLogPageSize = 25;
const hiddenActivityLogProcedurePaths = [
	"admin.createTeamFileUrl",
	"admin.createScreeningFileUrl",
	"admin.createRoundPdfExportDownloadUrl",
	"admin.createRoundDownloadUrl",
	"admin.createRoundPreviewUrl",
	"admin.previewMailCampaign",
	"roundProblemStatement.createAdminDownloadUrl",
];
const pdfExporterHealthUrl = env.PDF_EXPORTER_URL ? new URL("/health", env.PDF_EXPORTER_URL).toString() : null;

const idSchema = z.string().trim().min(1).max(128);
const roundInput = z.object({ round: roundIdSchema });
const teamInput = roundInput.extend({ teamId: idSchema });
const deliverableInput = z.object({ deliverableId: idSchema });
const submissionInput = z.object({ submissionId: idSchema });
const feedbackInput = submissionInput.extend({
	feedback: z.string().trim().min(1).max(100_000),
	score: z.number().finite().nonnegative().optional(),
});
const trackNameSchema = z.string().trim().min(1).max(160);
const fileUrlInput = z.object({
	teamId: idSchema,
	fileId: idSchema,
	disposition: z.enum(["inline", "attachment"]).default("inline"),
});

// ---------------------------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------------------------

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

/** Entries that belong on the screening page: applications, plus teams waiting for or holding a track. */
function screeningQueue(config: RoundConfig) {
	const conditions = [eq(roundAdmissionPaths.kind, "application")];
	if (config.trackMode === "ranked_preferences") conditions.push(isNotNull(roundEntries.preferenceSubmittedAt));
	if (config.trackMode === "admin_assign") conditions.push(eq(roundEntries.status, "approved"));
	return and(eq(roundEntries.roundId, config.id), or(...conditions));
}

function requireTrackChoice(config: RoundConfig, entry: { preferences: { id: string }[] }, trackId: string) {
	const track = config.tracks.find((candidate) => candidate.id === trackId);
	if (!track) throw new TRPCError({ code: "BAD_REQUEST", message: "TRACK_NOT_FOUND" });
	if (config.trackMode === "ranked_preferences" && entry.preferences.length
		&& !entry.preferences.some((preference) => preference.id === trackId)) {
		throw new TRPCError({ code: "BAD_REQUEST", message: "ASSIGNED_TRACK_MUST_BE_SUBMITTED" });
	}
	return track;
}

async function fileUrl(input: z.infer<typeof fileUrlInput>) {
	const [file] = await db.select().from(roundEntryFiles)
		.where(and(eq(roundEntryFiles.id, input.fileId), eq(roundEntryFiles.entryId, input.teamId))).limit(1);
	if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "FILE_NOT_FOUND" });
	return {
		url: await createDownloadUrl(file.objectKey, file.originalFilename, {
			disposition: input.disposition,
			contentType: file.mimeType,
		}),
	};
}

async function promoteOne(input: { sourceRound: string; targetRound: string; pathId: string }, sourceTeamId: string) {
	const fail = (reason: "NOT_FOUND" | "SOURCE_NOT_APPROVED" | "SOURCE_ELIMINATED" | "INVALID_ROSTER" | "MEMBER_CONFLICT",
		conflictingEmails: string[] = []) => ({ sourceTeamId, success: false as const, reason, conflictingEmails });
	const [source] = await db.select().from(roundEntries)
		.where(and(eq(roundEntries.id, sourceTeamId), eq(roundEntries.roundId, input.sourceRound))).limit(1);
	if (!source) return fail("NOT_FOUND");
	if (source.status !== "approved") return fail("SOURCE_NOT_APPROVED");
	if (source.isEliminated) return fail("SOURCE_ELIMINATED");
	const roster = await db.select().from(roundEntryMembers).where(eq(roundEntryMembers.entryId, source.id))
		.orderBy(desc(roundEntryMembers.isCaptain), asc(roundEntryMembers.fullName));
	const target = await requireRoundRow(input.targetRound);
	if (!roster.some((member) => member.isCaptain) || roster.length < target.teamSizeMin || roster.length > target.teamSizeMax) {
		return fail("INVALID_ROSTER");
	}
	const emails = roster.map((member) => member.email.trim().toLowerCase());
	const conflictQuery = () => db.select({ email: roundEntryMembers.email }).from(roundEntryMembers)
		.where(and(eq(roundEntryMembers.roundId, input.targetRound), inArray(sql<string>`lower(${roundEntryMembers.email})`, emails)));
	const conflicts = await conflictQuery();
	if (conflicts.length) return fail("MEMBER_CONFLICT", conflicts.map((item) => item.email));

	const recipients = await db.select({ id: user.id }).from(user).where(or(
		eq(user.id, source.captainId),
		inArray(sql<string>`lower(btrim(${user.email}))`, emails),
	));
	const targetTeamId = crypto.randomUUID();
	try {
		await db.batch([
			db.insert(roundEntries).values({
				id: targetTeamId,
				roundId: input.targetRound,
				admissionPathId: input.pathId,
				sourceEntryId: source.id,
				lineageId: source.lineageId,
				teamName: source.teamName,
				captainId: source.captainId,
				captainPhone: source.captainPhone,
				status: "approved",
				awarenessSource: source.awarenessSource,
				awarenessSourceDetail: source.awarenessSourceDetail,
				answers: source.answers,
			}),
			db.insert(roundEntryMembers).values(roster.map((member) => ({
				id: crypto.randomUUID(),
				entryId: targetTeamId,
				roundId: input.targetRound,
				fullName: member.fullName,
				email: member.email,
				birthdate: member.birthdate,
				universityName: member.universityName,
				isCaptain: member.isCaptain,
				phone: member.phone,
				facebookProfileUrl: member.facebookProfileUrl,
				answers: member.answers,
			}))),
			...(recipients.length ? [db.insert(userAnnouncements).values(recipients.map((recipient) => ({
				userId: recipient.id,
				type: "team_promoted" as const,
				roundId: input.targetRound,
				teamName: source.teamName,
				sourceKey: `team-promotion:${input.sourceRound}:${source.id}:${input.targetRound}`,
			}))).onConflictDoNothing({ target: [userAnnouncements.userId, userAnnouncements.sourceKey] })] : []),
		]);
	} catch (error) {
		if (isUniqueViolation(error)) return fail("MEMBER_CONFLICT", (await conflictQuery()).map((item) => item.email));
		throw error;
	}
	return { sourceTeamId, targetTeamId, success: true as const };
}

function identifiedSubmission(submissionId: string) {
	return and(eq(roundEntrySubmissions.id, submissionId), sql`not exists (
		select 1 from ${roundEntrySubmissions} as newer
		where newer.deliverable_id = ${roundEntrySubmissions.deliverableId}
			and newer.entry_id = ${roundEntrySubmissions.entryId}
			and newer.attempt_number > ${roundEntrySubmissions.attemptNumber}
	)`);
}

async function findLatestSubmission(submissionId: string) {
	const [submission] = await db.select().from(roundEntrySubmissions).where(identifiedSubmission(submissionId)).limit(1);
	if (!submission) throw new TRPCError({ code: "NOT_FOUND", message: "SUBMISSION_NOT_FOUND" });
	return submission;
}

async function minimumActiveTracks(roundId: string) {
	const round = await requireRoundRow(roundId);
	return round.trackMode === "ranked_preferences" ? round.preferenceCount : 0;
}

// ---------------------------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------------------------

export const adminRouter = router({
	manageAdmins: adminManagementRouter,
	roundConfig: roundConfigRouter,
	getHomeCountdownSettings: overviewProcedure.query(getHomeCountdownSettings),
	setHomeCountdownSettings: overviewProcedure.input(homeCountdownInputSchema).mutation(async ({ input }) => {
		const settings = await saveHomeCountdownSettings(input);
		revalidateTag(HOME_COUNTDOWN_CACHE_TAG, { expire: 0 });
		return settings;
	}),

	// Round operations ---------------------------------------------------------------------------
	listRounds: overviewProcedure.query(async () => (await listRoundConfigs()).map(adminRoundView)),
	listRoundOptions: adminProcedure.query(async () => (await listRoundConfigs()).map((config) => ({
		id: config.id,
		slug: config.slug,
		name: config.name,
		trackMode: config.trackMode,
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
		const [updated] = await db.update(rounds).set({ [columns[input.flag]]: input.value, updatedAt: new Date() })
			.where(eq(rounds.id, input.round)).returning({ id: rounds.id });
		if (!updated) throw new TRPCError({ code: "NOT_FOUND", message: "ROUND_NOT_FOUND" });
		if (input.flag === "admissionOpen" && input.value) {
			const config = await requireRoundConfig(input.round);
			if (!config.registrationPath) throw new TRPCError({ code: "BAD_REQUEST", message: "ROUND_HAS_NO_REGISTRATION" });
		}
		return { round: input.round, flag: input.flag, value: input.value };
	}),
	setDeliverableOpen: overviewProcedure.input(deliverableInput.extend({ isOpen: z.boolean() })).mutation(async ({ input }) => {
		const [updated] = await db.update(roundDeliverables).set({ isOpen: input.isOpen, updatedAt: new Date() })
			.where(eq(roundDeliverables.id, input.deliverableId)).returning({ id: roundDeliverables.id });
		if (!updated) throw new TRPCError({ code: "NOT_FOUND", message: "DELIVERABLE_NOT_FOUND" });
		return { deliverableId: updated.id, isOpen: input.isOpen };
	}),

	// Tracks --------------------------------------------------------------------------------------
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
		for (const [index, id] of input.orderedIds.entries()) {
			await db.update(roundTracks).set({ displayOrder: index + 1, updatedAt: new Date() }).where(eq(roundTracks.id, id));
		}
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

	// Activity log and users ----------------------------------------------------------------------
	listActivityLogs: activityLogsProcedure.input(z.object({
		cursor: z.object({ createdAt: z.coerce.date(), id: idSchema }).optional(),
	})).query(async ({ input }) => {
		const rows = await db.select().from(adminActivityLogs)
			.where(and(
				notInArray(adminActivityLogs.procedurePath, hiddenActivityLogProcedurePaths),
				input.cursor ? or(
					lt(adminActivityLogs.createdAt, input.cursor.createdAt),
					and(eq(adminActivityLogs.createdAt, input.cursor.createdAt), lt(adminActivityLogs.id, input.cursor.id)),
				) : undefined,
			))
			.orderBy(desc(adminActivityLogs.createdAt), desc(adminActivityLogs.id))
			.limit(activityLogPageSize + 1);
		const items = rows.slice(0, activityLogPageSize);
		const lastItem = items.at(-1);
		return {
			items,
			nextCursor: rows.length > activityLogPageSize && lastItem ? { createdAt: lastItem.createdAt, id: lastItem.id } : null,
		};
	}),
	listUsers: usersProcedure.query(async () => {
		const users = await db.select({
			id: user.id, name: user.name, email: user.email,
			emailVerified: user.emailVerified, image: user.image, adminRole: adminEmails.role,
			createdAt: user.createdAt, updatedAt: user.updatedAt,
		}).from(user)
			.leftJoin(adminEmails, eq(adminEmails.email, sql`lower(btrim(${user.email}))`))
			.orderBy(desc(user.createdAt));
		return users.map(({ adminRole, ...listedUser }) => ({ ...listedUser, role: adminRole ?? ("user" as const) }));
	}),
	getUserStats: usersProcedure.query(async () => {
		const [stats] = await db.select({ totalUsers: count() }).from(user);
		return { totalUsers: Number(stats?.totalUsers ?? 0) };
	}),

	// Teams ---------------------------------------------------------------------------------------
	listTeams: teamsProcedure.input(roundInput).query(({ input }) => loadEntries(eq(roundEntries.roundId, input.round))),
	exportTeams: teamsProcedure.input(roundInput).query(async ({ input }) => {
		const entries = await loadEntries(eq(roundEntries.roundId, input.round));
		const roster = await loadRosters(entries.map((entry) => entry.id));
		return entries.map((entry) => ({
			...entry,
			members: roster.filter((member) => member.teamId === entry.id),
		}));
	}),
	getTeamStats: teamsProcedure.input(roundInput).query(async ({ input }) => {
		const [teamStatsRows, participantStatsRows, awarenessStatsRows] = await Promise.all([
			db.select({
				totalTeams: count(),
				pendingTeams: sql<number>`count(*) filter (where ${roundEntries.status} = 'pending')`,
				approvedTeams: sql<number>`count(*) filter (where ${roundEntries.status} = 'approved')`,
				rejectedTeams: sql<number>`count(*) filter (where ${roundEntries.status} = 'rejected')`,
				eliminatedTeams: sql<number>`count(*) filter (where ${roundEntries.isEliminated} = true)`,
			}).from(roundEntries).where(eq(roundEntries.roundId, input.round)),
			db.select({ totalParticipants: count() }).from(roundEntryMembers).where(eq(roundEntryMembers.roundId, input.round)),
			db.select({ awarenessSource: roundEntries.awarenessSource, total: count() }).from(roundEntries)
				.where(and(eq(roundEntries.roundId, input.round), isNotNull(roundEntries.awarenessSource)))
				.groupBy(roundEntries.awarenessSource),
		]);
		const [teamStats] = teamStatsRows;
		const awarenessSourceCounts = awarenessStatsRows.length === 0 ? null : Object.fromEntries(
			awarenessSources.map((source) => [source,
				Number(awarenessStatsRows.find((row) => row.awarenessSource === source)?.total ?? 0)]),
		) as Record<AwarenessSource, number>;
		return {
			totalTeams: Number(teamStats?.totalTeams ?? 0),
			totalParticipants: Number(participantStatsRows[0]?.totalParticipants ?? 0),
			pendingTeams: Number(teamStats?.pendingTeams ?? 0),
			approvedTeams: Number(teamStats?.approvedTeams ?? 0),
			rejectedTeams: Number(teamStats?.rejectedTeams ?? 0),
			eliminatedTeams: Number(teamStats?.eliminatedTeams ?? 0),
			awarenessSourceCounts,
		};
	}),
	getTeam: teamsProcedure.input(teamInput).query(async ({ input }) => {
		const entry = await requireEntry(input.teamId, input.round);
		const members = await loadRosters([entry.id]);
		return { ...entry, round: input.round, members };
	}),
	updateTeamStatus: teamsProcedure.input(teamInput.extend({ status: z.enum(["approved", "rejected"]) })).mutation(async ({ input }) => {
		const entry = await requireEntry(input.teamId, input.round);
		if (entry.admissionKind === "application") {
			throw new TRPCError({ code: "BAD_REQUEST", message: "APPLICATION_DECISIONS_USE_SCREENING" });
		}
		if (entry.status === input.status) throw new TRPCError({ code: "CONFLICT", message: "STATUS_UNCHANGED" });
		const [result] = await db.update(roundEntries).set({
			status: input.status,
			approvalSequence: sql`${roundEntries.approvalSequence} + 1`,
			...(input.status === "approved" ? {} : { isEliminated: false }),
			updatedAt: new Date(),
		}).where(and(eq(roundEntries.id, entry.id), eq(roundEntries.status, entry.status)))
			.returning({ id: roundEntries.id, status: roundEntries.status });
		if (!result) throw new TRPCError({ code: "CONFLICT", message: "TEAM_CHANGED_WHILE_UPDATING" });
		return result;
	}),
	setTeamsEliminated: teamsProcedure.input(roundInput.extend({
		teamIds: z.array(idSchema).min(1).max(500),
		isEliminated: z.boolean(),
	})).mutation(async ({ input }) => {
		if (new Set(input.teamIds).size !== input.teamIds.length) {
			throw new TRPCError({ code: "BAD_REQUEST", message: "DUPLICATE_TEAM_IDS" });
		}
		const selected = await db.select({ id: roundEntries.id, status: roundEntries.status }).from(roundEntries)
			.where(and(eq(roundEntries.roundId, input.round), inArray(roundEntries.id, input.teamIds)));
		if (selected.length !== input.teamIds.length || selected.some((team) => team.status !== "approved")) {
			throw new TRPCError({ code: "CONFLICT", message: "TEAMS_NOT_ELIGIBLE_FOR_ELIMINATION_UPDATE" });
		}
		await db.update(roundEntries).set({ isEliminated: input.isEliminated, updatedAt: new Date() })
			.where(and(eq(roundEntries.roundId, input.round), inArray(roundEntries.id, input.teamIds),
				eq(roundEntries.status, "approved")));
		return { updatedCount: input.teamIds.length, isEliminated: input.isEliminated };
	}),
	promoteTeams: teamsProcedure.input(z.object({
		sourceRound: roundIdSchema,
		targetRound: roundIdSchema,
		teamIds: z.array(idSchema).min(1).max(500),
	})).mutation(async ({ input }) => {
		if (new Set(input.teamIds).size !== input.teamIds.length) {
			throw new TRPCError({ code: "BAD_REQUEST", message: "DUPLICATE_TEAM_IDS" });
		}
		const [path] = await db.select({ id: roundAdmissionPaths.id }).from(roundAdmissionPaths).where(and(
			eq(roundAdmissionPaths.roundId, input.targetRound),
			eq(roundAdmissionPaths.kind, "promotion"),
			eq(roundAdmissionPaths.sourceRoundId, input.sourceRound),
		)).limit(1);
		if (!path) throw new TRPCError({ code: "BAD_REQUEST", message: "PROMOTION_PATH_NOT_CONFIGURED" });
		const results = [];
		for (const teamId of input.teamIds) {
			results.push(await promoteOne({ ...input, pathId: path.id }, teamId));
		}
		return { results };
	}),
	createTeamFileUrl: teamsProcedure.input(fileUrlInput).mutation(({ input }) => fileUrl(input)),

	// Screening -----------------------------------------------------------------------------------
	listScreeningRounds: screeningProcedure.query(async () => (await listRoundConfigs())
		.filter((config) => config.registrationPath?.kind === "application" || usesTracks(config))
		.map((config) => ({ id: config.id, slug: config.slug, name: config.name, trackMode: config.trackMode }))),
	getScreeningStats: screeningProcedure.input(roundInput).query(async ({ input }) => {
		const config = await requireRoundConfig(input.round);
		const entries = await loadEntries(screeningQueue(config));
		const tracks = activeTracks(config);
		return {
			totalTeams: entries.length,
			waitingForPreferences: entries.filter((entry) => entry.preferenceStatus === "not_submitted").length,
			pendingScreening: entries.filter((entry) => entry.status === "pending").length,
			approvedTeams: entries.filter((entry) => entry.status === "approved").length,
			rejectedTeams: entries.filter((entry) => entry.status === "rejected").length,
			assignedTeams: entries.filter((entry) => entry.trackId !== null).length,
			trackAssignments: tracks.map((track) => ({
				trackId: track.id,
				trackName: track.name,
				assignedTeams: entries.filter((entry) => entry.trackId === track.id).length,
			})),
		};
	}),
	listScreeningTeams: screeningProcedure.input(roundInput).query(async ({ input }) => {
		const config = await requireRoundConfig(input.round);
		const entries = await loadEntries(screeningQueue(config),
			[asc(sql`coalesce(${roundEntries.preferenceSubmittedAt}, ${roundEntries.createdAt})`), asc(roundEntries.teamName)]);
		const roster = await loadRosters(entries.map((entry) => entry.id));
		return entries.map((entry) => ({
			...entry,
			readyAt: entry.preferenceSubmittedAt ?? entry.createdAt,
			members: roster.filter((member) => member.teamId === entry.id).map((member) => ({
				id: member.id,
				fullName: member.fullName,
				isCaptain: member.isCaptain,
				cv: member.cv,
				proofCount: member.proofs.length,
			})),
		}));
	}),
	getScreeningTeamDetail: screeningProcedure.input(teamInput).query(async ({ input }) => {
		const entry = await requireEntry(input.teamId, input.round);
		const members = await loadRosters([entry.id]);
		return { ...entry, members };
	}),
	decideScreeningTeam: screeningProcedure.input(z.discriminatedUnion("status", [
		teamInput.extend({ status: z.literal("approved"), trackId: idSchema.optional() }),
		teamInput.extend({ status: z.literal("rejected") }),
	])).mutation(async ({ input }) => {
		const config = await requireRoundConfig(input.round);
		const entry = await requireEntry(input.teamId, input.round);
		const isApproval = input.status === "approved";
		const allowed = isApproval ? entry.status === "pending" || entry.status === "rejected" : entry.status === "pending";
		if (entry.admissionKind !== "application" || !allowed
			|| (config.trackMode === "ranked_preferences" && entry.preferenceStatus === "not_submitted")) {
			throw new TRPCError({ code: "CONFLICT", message: "TEAM_NOT_READY_FOR_SCREENING" });
		}
		let trackId: string | null = null;
		if (isApproval && usesTracks(config)) {
			if (!input.trackId) throw new TRPCError({ code: "BAD_REQUEST", message: "TRACK_REQUIRED" });
			trackId = requireTrackChoice(config, entry, input.trackId).id;
		}
		const [result] = await db.update(roundEntries).set({
			status: input.status,
			approvalSequence: sql`${roundEntries.approvalSequence} + 1`,
			...(trackId ? { trackId, trackAssignedAt: new Date() } : {}),
			updatedAt: new Date(),
		}).where(and(eq(roundEntries.id, entry.id), eq(roundEntries.status, entry.status)))
			.returning({ id: roundEntries.id, status: roundEntries.status, trackId: roundEntries.trackId });
		if (!result) throw new TRPCError({ code: "CONFLICT", message: "TEAM_CHANGED_WHILE_SCREENING" });
		return result;
	}),
	assignTrack: screeningProcedure.input(teamInput.extend({ trackId: idSchema })).mutation(async ({ input }) => {
		const config = await requireRoundConfig(input.round);
		if (!usesTracks(config)) throw new TRPCError({ code: "BAD_REQUEST", message: "ROUND_HAS_NO_TRACKS" });
		const entry = await requireEntry(input.teamId, input.round);
		if (entry.status !== "approved"
			|| (config.trackMode === "ranked_preferences" && entry.preferenceStatus === "not_submitted")) {
			throw new TRPCError({ code: "CONFLICT", message: "TEAM_NOT_READY_FOR_ASSIGNMENT" });
		}
		requireTrackChoice(config, entry, input.trackId);
		if (entry.trackId === input.trackId) throw new TRPCError({ code: "CONFLICT", message: "TRACK_ALREADY_ASSIGNED" });
		const [result] = await db.update(roundEntries).set({ trackId: input.trackId, trackAssignedAt: new Date(), updatedAt: new Date() })
			.where(and(eq(roundEntries.id, entry.id), eq(roundEntries.status, "approved"),
				entry.trackId ? eq(roundEntries.trackId, entry.trackId) : sql`${roundEntries.trackId} is null`))
			.returning({ id: roundEntries.id });
		if (!result) throw new TRPCError({ code: "CONFLICT", message: "TEAM_CHANGED_WHILE_ASSIGNING" });
		return { id: entry.id, preferenceStatus: "assigned" as const, assignedTrackId: input.trackId };
	}),
	createScreeningFileUrl: screeningProcedure.input(fileUrlInput).mutation(({ input }) => fileUrl(input)),

	// Mail ----------------------------------------------------------------------------------------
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
	})).query(({ input }) => listMailCampaignTeams(input)),
	sendMailCampaignTeam: mailProcedure.input(z.object({ campaignId: idSchema, teamId: idSchema }))
		.mutation(({ input }) => sendMailCampaignTeam(input.campaignId, input.teamId)),

	// Submissions ---------------------------------------------------------------------------------
	getLatestRoundPdfExport: roundsProcedure.input(deliverableInput).query(async ({ input }) => {
		const [job] = await db.select({
			id: pdfExportJobs.id, status: pdfExportJobs.status, fileCount: pdfExportJobs.fileCount,
			totalSourceBytes: pdfExportJobs.totalSourceBytes, archiveBytes: pdfExportJobs.archiveBytes,
			createdAt: pdfExportJobs.createdAt, startedAt: pdfExportJobs.startedAt,
			completedAt: pdfExportJobs.completedAt, expiresAt: pdfExportJobs.expiresAt,
		}).from(pdfExportJobs).where(eq(pdfExportJobs.deliverableId, input.deliverableId))
			.orderBy(desc(pdfExportJobs.createdAt)).limit(1);
		return job ? { ...job, wakeUrl: pdfExporterHealthUrl } : null;
	}),
	createRoundPdfExport: roundsProcedure.input(deliverableInput).mutation(async ({ ctx, input }) => {
		const deliverable = await requireDeliverable(input.deliverableId);
		const [created] = await db.insert(pdfExportJobs).values({
			id: crypto.randomUUID(), round: deliverable.roundId, deliverableId: deliverable.id,
			requestedByUserId: ctx.session.user.id,
		}).onConflictDoNothing().returning({ id: pdfExportJobs.id, status: pdfExportJobs.status });
		if (created) return { ...created, wakeUrl: pdfExporterHealthUrl };
		const [active] = await db.select({ id: pdfExportJobs.id, status: pdfExportJobs.status }).from(pdfExportJobs)
			.where(and(eq(pdfExportJobs.deliverableId, deliverable.id), inArray(pdfExportJobs.status, ["pending", "processing"])))
			.orderBy(desc(pdfExportJobs.createdAt)).limit(1);
		if (active) return { ...active, wakeUrl: pdfExporterHealthUrl };
		throw new TRPCError({ code: "CONFLICT", message: "PDF_EXPORT_CONFLICT" });
	}),
	createRoundPdfExportDownloadUrl: roundsProcedure.input(deliverableInput.extend({ exportId: idSchema })).mutation(async ({ input }) => {
		const deliverable = await requireDeliverable(input.deliverableId);
		const [job] = await db.select({ objectKey: pdfExportJobs.archiveObjectKey, filename: pdfExportJobs.archiveFilename })
			.from(pdfExportJobs).where(and(
				eq(pdfExportJobs.id, input.exportId), eq(pdfExportJobs.deliverableId, deliverable.id),
				eq(pdfExportJobs.status, "completed"), gt(pdfExportJobs.expiresAt, new Date()),
			)).limit(1);
		if (!job?.objectKey) throw new TRPCError({ code: "NOT_FOUND", message: "PDF_EXPORT_NOT_AVAILABLE" });
		const filename = job.filename ?? roundSubmissionArchiveFilename(deliverable.filenameLabel);
		return { downloadUrl: await createDownloadUrl(job.objectKey, filename, { contentType: "application/zip" }) };
	}),
	listRoundSubmissions: roundsProcedure.input(deliverableInput).query(async ({ input }) => {
		const submissions = await db.select({
			id: roundEntrySubmissions.id,
			teamId: roundEntrySubmissions.entryId,
			originalFilename: roundEntrySubmissions.originalFilename,
			mimeType: roundEntrySubmissions.mimeType,
			fileSize: roundEntrySubmissions.fileSize,
			attemptNumber: roundEntrySubmissions.attemptNumber,
			createdAt: roundEntrySubmissions.createdAt,
			updatedAt: roundEntrySubmissions.updatedAt,
			feedbackDrafted: sql<boolean>`${roundEntrySubmissions.feedback} is not null and ${roundEntrySubmissions.feedbackPublished} = false`,
			feedbackPublished: roundEntrySubmissions.feedbackPublished,
			score: roundEntrySubmissions.score,
		}).from(roundEntrySubmissions)
			.where(and(eq(roundEntrySubmissions.deliverableId, input.deliverableId), sql`not exists (
				select 1 from ${roundEntrySubmissions} as newer
				where newer.deliverable_id = ${roundEntrySubmissions.deliverableId}
					and newer.entry_id = ${roundEntrySubmissions.entryId}
					and newer.attempt_number > ${roundEntrySubmissions.attemptNumber}
			)`))
			.orderBy(desc(roundEntrySubmissions.updatedAt));
		if (!submissions.length) return [];
		const teams = new Map((await loadEntries(inArray(roundEntries.id, submissions.map((item) => item.teamId))))
			.map((entry) => [entry.id, entry]));
		return submissions.flatMap((submission) => {
			const team = teams.get(submission.teamId);
			return team ? [{ ...submission, team }] : [];
		});
	}),
	getRoundSubmission: roundsProcedure.input(submissionInput).query(async ({ input }) => {
		const submission = await findLatestSubmission(input.submissionId);
		const team = await requireEntry(submission.entryId);
		const members = await loadRosters([team.id]);
		const { objectKey: _objectKey, ...details } = submission;
		return { ...details, team, members };
	}),
	saveRoundFeedbackDraft: roundsProcedure.input(feedbackInput).mutation(async ({ input }) => {
		const [submission] = await db.update(roundEntrySubmissions)
			.set({ feedback: input.feedback, ...(input.score !== undefined && { score: input.score }), feedbackPublished: false, updatedAt: new Date() })
			.where(identifiedSubmission(input.submissionId)).returning({ id: roundEntrySubmissions.id });
		if (!submission) throw new TRPCError({ code: "NOT_FOUND", message: "SUBMISSION_NOT_FOUND" });
		return { success: true };
	}),
	publishRoundFeedback: roundsProcedure.input(feedbackInput).mutation(async ({ input }) => {
		const [submission] = await db.update(roundEntrySubmissions)
			.set({ feedback: input.feedback, ...(input.score !== undefined && { score: input.score }), feedbackPublished: true, updatedAt: new Date() })
			.where(identifiedSubmission(input.submissionId)).returning({ id: roundEntrySubmissions.id });
		if (!submission) throw new TRPCError({ code: "NOT_FOUND", message: "SUBMISSION_NOT_FOUND" });
		return { success: true };
	}),
	publishAllRoundFeedbackDrafts: roundsProcedure.input(deliverableInput).mutation(async ({ input }) => {
		const published = await db.update(roundEntrySubmissions).set({ feedbackPublished: true }).where(and(
			eq(roundEntrySubmissions.deliverableId, input.deliverableId),
			eq(roundEntrySubmissions.feedbackPublished, false),
			isNotNull(roundEntrySubmissions.feedback),
			sql`not exists (
				select 1 from ${roundEntrySubmissions} as newer
				where newer.deliverable_id = ${roundEntrySubmissions.deliverableId}
					and newer.entry_id = ${roundEntrySubmissions.entryId}
					and newer.attempt_number > ${roundEntrySubmissions.attemptNumber}
			)`,
		)).returning({ id: roundEntrySubmissions.id });
		return { publishedCount: published.length };
	}),
	createRoundDownloadUrl: roundsProcedure.input(submissionInput).mutation(async ({ input }) => {
		const submission = await findLatestSubmission(input.submissionId);
		return { downloadUrl: await createDownloadUrl(submission.objectKey, submission.originalFilename) };
	}),
	createRoundPreviewUrl: roundsProcedure.input(submissionInput).mutation(async ({ input }) => {
		const submission = await findLatestSubmission(input.submissionId);
		if (submission.mimeType !== "application/pdf") throw new TRPCError({ code: "BAD_REQUEST", message: "UNSUPPORTED_PREVIEW" });
		return {
			previewUrl: await createDownloadUrl(submission.objectKey, submission.originalFilename,
				{ disposition: "inline", contentType: "application/pdf" }),
		};
	}),
});

