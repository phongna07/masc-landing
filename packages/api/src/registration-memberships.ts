import { db } from "@masc-landing/db";
import {
	roundAdmissionPaths,
	roundEntries,
	roundEntryFiles,
	roundEntryMembers,
	roundEntryPreferences,
	roundTracks,
} from "@masc-landing/db/schema/index";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";

import { preferenceStatusOf, type AdmissionKind, type PreferenceStatus, type RoundId } from "./rounds";

export type MembershipUser = { id: string; email: string };

export type MembershipMember = {
	id: string;
	fullName: string;
	email: string;
	birthdate: string;
	universityName: string;
	phone: string | null;
	facebookProfileUrl: string | null;
	isCaptain: boolean;
	hasCv: boolean;
	answers: Record<string, string>;
};

export type RegisteredMembership = {
	registered: true;
	round: RoundId;
	role: "captain" | "member";
	team: {
		id: string;
		name: string;
		status: "pending" | "approved" | "rejected";
		isEliminated: boolean;
		captainPhone: string;
		admissionKind: AdmissionKind;
		sourceRoundId: RoundId | null;
		sourceTeamId: string | null;
		preferenceStatus: PreferenceStatus;
		preferences: { id: string; name: string }[];
		assignedTrack: { id: string; name: string; isSubmissionOpen: boolean } | null;
		answers: Record<string, string>;
		members: MembershipMember[];
	};
};
export type Membership = RegisteredMembership | { registered: false; round: RoundId };

/** Finds the user's entries (as captain or listed member) in the given rounds. */
async function findEntries(user: MembershipUser, roundIds?: RoundId[]) {
	const email = user.email.trim().toLowerCase();
	const rows = await db.selectDistinctOn([roundEntries.roundId], {
		entryId: roundEntries.id,
		roundId: roundEntries.roundId,
		isCaptain: roundEntryMembers.isCaptain,
	}).from(roundEntryMembers)
		.innerJoin(roundEntries, eq(roundEntryMembers.entryId, roundEntries.id))
		.where(and(
			roundIds ? inArray(roundEntries.roundId, roundIds) : undefined,
			or(
				and(eq(roundEntries.captainId, user.id), eq(roundEntryMembers.isCaptain, true)),
				sql`lower(${roundEntryMembers.email}) = ${email}`,
			),
		))
		.orderBy(roundEntries.roundId, desc(roundEntryMembers.isCaptain));
	return rows;
}

async function buildMemberships(found: { entryId: string; roundId: string; isCaptain: boolean }[]) {
	if (!found.length) return new Map<RoundId, RegisteredMembership>();
	const entryIds = found.map((row) => row.entryId);
	const [entries, roster, cvs, preferences] = await Promise.all([
		db.select({
			id: roundEntries.id,
			roundId: roundEntries.roundId,
			teamName: roundEntries.teamName,
			status: roundEntries.status,
			isEliminated: roundEntries.isEliminated,
			captainPhone: roundEntries.captainPhone,
			admissionKind: roundAdmissionPaths.kind,
			sourceRoundId: roundAdmissionPaths.sourceRoundId,
			sourceEntryId: roundEntries.sourceEntryId,
			preferenceSubmittedAt: roundEntries.preferenceSubmittedAt,
			trackId: roundEntries.trackId,
			trackName: roundTracks.name,
			trackSubmissionOpen: roundTracks.submissionOpen,
			answers: roundEntries.answers,
		}).from(roundEntries)
			.innerJoin(roundAdmissionPaths, eq(roundEntries.admissionPathId, roundAdmissionPaths.id))
			.leftJoin(roundTracks, eq(roundEntries.trackId, roundTracks.id))
			.where(inArray(roundEntries.id, entryIds)),
		db.select({
			id: roundEntryMembers.id,
			entryId: roundEntryMembers.entryId,
			fullName: roundEntryMembers.fullName,
			email: roundEntryMembers.email,
			birthdate: roundEntryMembers.birthdate,
			universityName: roundEntryMembers.universityName,
			phone: roundEntryMembers.phone,
			facebookProfileUrl: roundEntryMembers.facebookProfileUrl,
			isCaptain: roundEntryMembers.isCaptain,
			answers: roundEntryMembers.answers,
		}).from(roundEntryMembers).where(inArray(roundEntryMembers.entryId, entryIds))
			.orderBy(desc(roundEntryMembers.isCaptain), asc(roundEntryMembers.fullName)),
		db.select({ memberId: roundEntryFiles.memberId }).from(roundEntryFiles)
			.where(and(inArray(roundEntryFiles.entryId, entryIds), eq(roundEntryFiles.kind, "cv"))),
		db.select({
			entryId: roundEntryPreferences.entryId,
			trackId: roundEntryPreferences.trackId,
			name: roundTracks.name,
			rank: roundEntryPreferences.rank,
		}).from(roundEntryPreferences)
			.innerJoin(roundTracks, eq(roundEntryPreferences.trackId, roundTracks.id))
			.where(inArray(roundEntryPreferences.entryId, entryIds))
			.orderBy(asc(roundEntryPreferences.rank)),
	]);
	const withCv = new Set(cvs.map((cv) => cv.memberId));
	const memberships = new Map<RoundId, RegisteredMembership>();
	for (const row of found) {
		const entry = entries.find((candidate) => candidate.id === row.entryId);
		if (!entry) continue;
		memberships.set(entry.roundId, {
			registered: true,
			round: entry.roundId,
			role: row.isCaptain ? "captain" : "member",
			team: {
				id: entry.id,
				name: entry.teamName,
				status: entry.status,
				isEliminated: entry.isEliminated,
				captainPhone: entry.captainPhone,
				admissionKind: entry.admissionKind,
				sourceRoundId: entry.sourceRoundId,
				sourceTeamId: entry.sourceEntryId,
				preferenceStatus: preferenceStatusOf(entry),
				preferences: preferences.filter((preference) => preference.entryId === entry.id)
					.map((preference) => ({ id: preference.trackId, name: preference.name })),
				assignedTrack: entry.trackId && entry.trackName !== null ? {
					id: entry.trackId,
					name: entry.trackName,
					isSubmissionOpen: entry.trackSubmissionOpen ?? false,
				} : null,
				answers: entry.answers,
				members: roster.filter((member) => member.entryId === entry.id)
					.map(({ entryId: _entryId, ...member }) => ({ ...member, hasCv: withCv.has(member.id) })),
			},
		});
	}
	return memberships;
}

export async function getRoundMembership(user: MembershipUser, round: RoundId): Promise<Membership> {
	const memberships = await buildMemberships(await findEntries(user, [round]));
	return memberships.get(round) ?? { registered: false, round };
}

/** Memberships keyed by round id; rounds without an entry are absent. */
export async function getRoundMemberships(user: MembershipUser): Promise<Record<RoundId, RegisteredMembership>> {
	return Object.fromEntries(await buildMemberships(await findEntries(user)));
}
