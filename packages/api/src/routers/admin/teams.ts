import { db } from "@masc-landing/db";
import { roundAdmissionPaths, roundEntries, roundEntryMembers, user, userAnnouncements } from "@masc-landing/db/schema/index";
import { TRPCError } from "@trpc/server";
import { and, asc, count, desc, eq, exists, inArray, isNotNull, or, sql } from "drizzle-orm";
import { z } from "zod";

import { adminAreaProcedure } from "../../index";
import { awarenessSources, type AwarenessSource, requiredText } from "../../registration-schema";
import { loadEntries, loadRosters, requireEntry } from "../../round-entries";
import { addRosterMember, removeRosterMember, renameTeam, rosterMemberSchema, updateRosterMember } from "../../roster";
import { requireRoundRow } from "../../round-store";
import { roundIdSchema } from "../../rounds";
import { searchCondition } from "../../search";
import { isUniqueViolation } from "../../storage";
import { fileUrl, fileUrlInput, idSchema, pageInput, roundInput, teamInput } from "./shared";

const teamsProcedure = adminAreaProcedure("teams");
const teamPageSize = 50;
const memberInput = teamInput.extend({ memberId: idSchema });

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

export const teamProcedures = {
	listTeams: teamsProcedure.input(roundInput.extend(pageInput.shape).extend({
		status: z.enum(["pending", "approved", "rejected"]).optional(),
	})).query(async ({ input }) => {
		const memberMatches = searchCondition(input.search, [roundEntries.teamName, roundEntryMembers.fullName, roundEntryMembers.email],
			[roundEntryMembers.phone, roundEntries.captainPhone]);
		const where = and(eq(roundEntries.roundId, input.round), input.status ? eq(roundEntries.status, input.status) : undefined,
			memberMatches ? exists(db.select({ id: roundEntryMembers.id }).from(roundEntryMembers)
				.where(and(eq(roundEntryMembers.entryId, roundEntries.id), memberMatches))) : undefined);
		const [items, matching] = await Promise.all([
			loadEntries(where, undefined, { limit: teamPageSize, offset: input.page * teamPageSize }),
			db.select({ id: roundEntries.id, status: roundEntries.status, isEliminated: roundEntries.isEliminated })
				.from(roundEntries).where(where).orderBy(desc(roundEntries.createdAt), asc(roundEntries.teamName), asc(roundEntries.id)),
		]);
		return {
			items,
			total: matching.length,
			pageSize: teamPageSize,
			/** Approved teams on every page, so "select all" is not limited to the visible one. */
			selectable: matching.filter((team) => team.status === "approved").map(({ id, isEliminated }) => ({ id, isEliminated })),
		};
	}),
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
	renameTeam: teamsProcedure.input(teamInput.extend({ teamName: requiredText(100) })).mutation(async ({ input }) => {
		const team = await requireEntry(input.teamId, input.round);
		return renameTeam(team.id, input.teamName);
	}),
	updateTeamMember: teamsProcedure.input(memberInput.extend({
		personalDetails: rosterMemberSchema.partial().refine((changes) => Object.keys(changes).length > 0, "NO_CHANGES"),
	})).mutation(async ({ input }) => {
		const team = await requireEntry(input.teamId, input.round);
		return updateRosterMember(team.id, input.memberId, input.personalDetails);
	}),
	addTeamMember: teamsProcedure.input(teamInput.extend({ personalDetails: rosterMemberSchema })).mutation(async ({ input }) => {
		const [team, round] = await Promise.all([requireEntry(input.teamId, input.round), requireRoundRow(input.round)]);
		return addRosterMember(team, round.teamSizeMax, input.personalDetails);
	}),
	removeTeamMember: teamsProcedure.input(memberInput).mutation(async ({ input }) => {
		const team = await requireEntry(input.teamId, input.round);
		return removeRosterMember(team.id, input.memberId);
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
};
