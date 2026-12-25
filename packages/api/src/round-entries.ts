import { db } from "@masc-landing/db";
import {
	roundAdmissionPaths,
	roundEntries,
	roundEntryFiles,
	roundEntryMembers,
	roundEntryPreferences,
	roundTracks,
} from "@masc-landing/db/schema/index";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { preferenceStatusOf } from "./rounds";

const sourceEntry = alias(roundEntries, "source_entry");

const captainName = sql<string | null>`(select ${roundEntryMembers.fullName} from ${roundEntryMembers}
	where ${roundEntryMembers.entryId} = ${roundEntries.id} and ${roundEntryMembers.isCaptain} = true limit 1)`;
const captainEmail = sql<string | null>`(select ${roundEntryMembers.email} from ${roundEntryMembers}
	where ${roundEntryMembers.entryId} = ${roundEntries.id} and ${roundEntryMembers.isCaptain} = true limit 1)`;
const memberCount = sql<number>`(select count(*)::integer from ${roundEntryMembers}
	where ${roundEntryMembers.entryId} = ${roundEntries.id})`;

/** Entries with their admission, source, captain and track details, newest first. */
export async function loadEntries(where: SQL | undefined, orderBy: SQL[] = [desc(roundEntries.createdAt), asc(roundEntries.teamName), asc(roundEntries.id)],
	page?: { limit: number; offset: number }) {
	const query = db.select({
		id: roundEntries.id,
		roundId: roundEntries.roundId,
		name: roundEntries.teamName,
		status: roundEntries.status,
		isEliminated: roundEntries.isEliminated,
		createdAt: roundEntries.createdAt,
		captainPhone: roundEntries.captainPhone,
		awarenessSource: roundEntries.awarenessSource,
		awarenessSourceDetail: roundEntries.awarenessSourceDetail,
		admissionPathId: roundEntries.admissionPathId,
		admissionKind: roundAdmissionPaths.kind,
		sourceRound: roundAdmissionPaths.sourceRoundId,
		sourceTeamId: roundEntries.sourceEntryId,
		sourceTeamName: sourceEntry.teamName,
		preferenceSubmittedAt: roundEntries.preferenceSubmittedAt,
		trackId: roundEntries.trackId,
		trackAssignedAt: roundEntries.trackAssignedAt,
		answers: roundEntries.answers,
		captainName,
		captainEmail,
		memberCount,
	}).from(roundEntries)
		.innerJoin(roundAdmissionPaths, eq(roundEntries.admissionPathId, roundAdmissionPaths.id))
		.leftJoin(sourceEntry, eq(roundEntries.sourceEntryId, sourceEntry.id))
		.where(where)
		.orderBy(...orderBy);
	return attachTracks(await (page ? query.limit(page.limit).offset(page.offset) : query));
}

async function attachTracks<Row extends { id: string; trackId: string | null; preferenceSubmittedAt: Date | null }>(rows: Row[]) {
	if (!rows.length) return [];
	const ids = rows.map((row) => row.id);
	const trackIds = [...new Set(rows.flatMap((row) => row.trackId ? [row.trackId] : []))];
	const [preferences, tracks] = await Promise.all([
		db.select({
			entryId: roundEntryPreferences.entryId,
			id: roundEntryPreferences.trackId,
			name: roundTracks.name,
		}).from(roundEntryPreferences)
			.innerJoin(roundTracks, eq(roundEntryPreferences.trackId, roundTracks.id))
			.where(inArray(roundEntryPreferences.entryId, ids))
			.orderBy(asc(roundEntryPreferences.rank)),
		trackIds.length
			? db.select({ id: roundTracks.id, name: roundTracks.name }).from(roundTracks).where(inArray(roundTracks.id, trackIds))
			: Promise.resolve([]),
	]);
	const trackById = new Map(tracks.map((track) => [track.id, track]));
	return rows.map((row) => ({
		...row,
		preferenceStatus: preferenceStatusOf(row),
		preferences: preferences.filter((preference) => preference.entryId === row.id)
			.map(({ entryId: _entryId, ...preference }) => preference),
		assignedTrack: row.trackId ? trackById.get(row.trackId) ?? null : null,
	}));
}

export type EntryRow = Awaited<ReturnType<typeof loadEntries>>[number];

export async function requireEntry(entryId: string, roundId?: string) {
	const [entry] = await loadEntries(and(eq(roundEntries.id, entryId),
		roundId ? eq(roundEntries.roundId, roundId) : undefined));
	if (!entry) throw new TRPCError({ code: "NOT_FOUND", message: "TEAM_NOT_FOUND" });
	return entry;
}

export async function loadRosters(entryIds: string[]) {
	if (!entryIds.length) return [];
	const [members, files] = await Promise.all([
		db.select({
			id: roundEntryMembers.id,
			teamId: roundEntryMembers.entryId,
			fullName: roundEntryMembers.fullName,
			email: roundEntryMembers.email,
			birthdate: roundEntryMembers.birthdate,
			universityName: roundEntryMembers.universityName,
			isCaptain: roundEntryMembers.isCaptain,
			phone: roundEntryMembers.phone,
			facebookProfileUrl: roundEntryMembers.facebookProfileUrl,
			answers: roundEntryMembers.answers,
		}).from(roundEntryMembers).where(inArray(roundEntryMembers.entryId, entryIds))
			.orderBy(asc(roundEntryMembers.entryId), desc(roundEntryMembers.isCaptain), asc(roundEntryMembers.fullName)),
		db.select({
			id: roundEntryFiles.id,
			memberId: roundEntryFiles.memberId,
			kind: roundEntryFiles.kind,
			filename: roundEntryFiles.originalFilename,
			mimeType: roundEntryFiles.mimeType,
			fileSize: roundEntryFiles.fileSize,
		}).from(roundEntryFiles).where(inArray(roundEntryFiles.entryId, entryIds))
			.orderBy(asc(roundEntryFiles.createdAt), asc(roundEntryFiles.originalFilename)),
	]);
	return members.map((member) => {
		const memberFiles = files.filter((file) => file.memberId === member.id);
		const cv = memberFiles.find((file) => file.kind === "cv");
		return {
			...member,
			cv: cv ? { id: cv.id, filename: cv.filename, fileSize: cv.fileSize } : null,
			proofs: memberFiles.filter((file) => file.kind === "proof")
				.map(({ memberId: _memberId, kind: _kind, ...file }) => file),
		};
	});
}

export type RosterMember = Awaited<ReturnType<typeof loadRosters>>[number];
