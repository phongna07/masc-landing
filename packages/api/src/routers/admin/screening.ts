import { db } from "@masc-landing/db";
import { roundAdmissionPaths, roundEntries } from "@masc-landing/db/schema/index";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, isNotNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { adminAreaProcedure } from "../../index";
import { loadEntries, loadRosters, requireEntry } from "../../round-entries";
import { activeTracks, listRoundConfigs, requireRoundConfig, type RoundConfig, usesTracks } from "../../round-store";
import { fileUrl, fileUrlInput, idSchema, roundInput, teamInput } from "./shared";

const screeningProcedure = adminAreaProcedure("screening");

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

export const screeningProcedures = {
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
};
