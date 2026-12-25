import { db } from "@masc-landing/db";
import { roundEntries, roundEntryFiles, roundEntryMembers, roundEntrySubmissions } from "@masc-landing/db/schema/index";
import { TRPCError } from "@trpc/server";
import { and, eq, notExists } from "drizzle-orm";
import { z } from "zod";

import { isValidBirthdate } from "./registration";
import { facebookProfileUrlSchema, normalizedEmail, phoneSchema, requiredText } from "./registration-schema";
import { bestEffortDelete, isUniqueViolation } from "./storage";

/** Organizers may accept someone outside the usual age range, so only the date itself is checked. */
export const rosterMemberSchema = z.object({
	fullName: requiredText(120),
	email: normalizedEmail,
	birthdate: z.string().trim().refine(isValidBirthdate, { message: "INVALID_BIRTHDATE" }),
	universityName: requiredText(160),
	phone: phoneSchema.nullable(),
	facebookProfileUrl: facebookProfileUrlSchema.nullable(),
});

function rethrowRosterError(error: unknown): never {
	if (isUniqueViolation(error)) throw new TRPCError({ code: "CONFLICT", message: "EMAIL_ALREADY_REGISTERED" });
	throw error;
}

async function requireMember(teamId: string, memberId: string) {
	const [member] = await db.select().from(roundEntryMembers)
		.where(and(eq(roundEntryMembers.id, memberId), eq(roundEntryMembers.entryId, teamId))).limit(1);
	if (!member) throw new TRPCError({ code: "NOT_FOUND", message: "MEMBER_NOT_FOUND" });
	return member;
}

export async function updateRosterMember(teamId: string, memberId: string, changes: Partial<z.infer<typeof rosterMemberSchema>>) {
	const member = await requireMember(teamId, memberId);
	// The captain's email comes from the Google account that registered the team.
	if (member.isCaptain && changes.email !== undefined && changes.email !== member.email.trim().toLowerCase()) {
		throw new TRPCError({ code: "BAD_REQUEST", message: "CAPTAIN_EMAIL_FIXED" });
	}
	const { phone, ...details } = changes;
	if (member.isCaptain && phone === null) throw new TRPCError({ code: "BAD_REQUEST", message: "CAPTAIN_PHONE_REQUIRED" });
	// The team stores the captain's phone too. Rounds that do not collect phone numbers store only that copy.
	const memberPhone = phone === undefined || (member.isCaptain && member.phone === null) ? {} : { phone };
	const memberChanges = { ...details, ...memberPhone };
	await db.batch([
		db.update(roundEntries).set({ updatedAt: new Date(), ...(member.isCaptain && phone ? { captainPhone: phone } : {}) })
			.where(eq(roundEntries.id, teamId)),
		...(Object.keys(memberChanges).length ? [db.update(roundEntryMembers).set(memberChanges)
			.where(and(eq(roundEntryMembers.id, memberId), eq(roundEntryMembers.entryId, teamId)))] : []),
	]).catch(rethrowRosterError);
	return { id: memberId };
}

export async function addRosterMember(team: { id: string; roundId: string; memberCount: number }, teamSizeMax: number,
	member: z.infer<typeof rosterMemberSchema>) {
	if (team.memberCount >= teamSizeMax) throw new TRPCError({ code: "CONFLICT", message: "TEAM_FULL" });
	const [added] = await db.insert(roundEntryMembers).values({ entryId: team.id, roundId: team.roundId, isCaptain: false, ...member })
		.returning({ id: roundEntryMembers.id }).catch(rethrowRosterError);
	return added!;
}

/**
 * Removes a member and their uploaded files. Someone who submitted work stays, because the submission
 * records who sent it, and a team always keeps its captain.
 */
export async function removeRosterMember(teamId: string, memberId: string) {
	const member = await requireMember(teamId, memberId);
	if (member.isCaptain) throw new TRPCError({ code: "BAD_REQUEST", message: "CAPTAIN_CANNOT_LEAVE" });
	const files = await db.select({ key: roundEntryFiles.objectKey }).from(roundEntryFiles).where(eq(roundEntryFiles.memberId, memberId));
	const [removed] = await db.delete(roundEntryMembers).where(and(
		eq(roundEntryMembers.id, memberId), eq(roundEntryMembers.entryId, teamId), eq(roundEntryMembers.isCaptain, false),
		notExists(db.select({ id: roundEntrySubmissions.id }).from(roundEntrySubmissions).where(eq(roundEntrySubmissions.submittedByMemberId, memberId))),
	)).returning({ id: roundEntryMembers.id });
	if (!removed) throw new TRPCError({ code: "CONFLICT", message: "MEMBER_HAS_SUBMISSIONS" });
	await bestEffortDelete(files.map((file) => file.key));
	return removed;
}

export async function renameTeam(teamId: string, teamName: string) {
	await db.update(roundEntries).set({ teamName, updatedAt: new Date() }).where(eq(roundEntries.id, teamId));
	return { id: teamId };
}
