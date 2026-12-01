import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { MAX_PROBLEM_STATEMENT_FILE_SIZE } from "./round-one-problem-statements";
import { roundIdSchema, type RoundId } from "./rounds";
import { resolveSubmissionAvailability } from "./submission-availability-policy";

export const problemStatementFileSchema = z.object({
	round: roundIdSchema,
	trackId: z.string().trim().min(1).max(128).nullable().default(null),
	filename: z.string().trim().min(1).max(255).refine((name) => name.toLowerCase().endsWith(".pdf"), "UNSUPPORTED_FILE"),
	mimeType: z.literal("application/pdf"),
	fileSize: z.number().int().positive().max(MAX_PROBLEM_STATEMENT_FILE_SIZE),
});

type ProblemStatementMembership = {
	registered: boolean;
	round: RoundId;
	team?: { status: "pending" | "approved" | "rejected"; assignedTrack?: { isSubmissionOpen: boolean } | null };
};

/** Approved teams of the round may read its documents; track documents also need an assigned track. */
export function isAdmittedToProblemStatementRound(round: RoundId, membership: ProblemStatementMembership,
	options: { requiresTrack?: boolean } = {}) {
	return membership.round === round && membership.registered
		&& membership.team?.status === "approved"
		&& (!options.requiresTrack || membership.team.assignedTrack != null);
}

/** Reminds approved teams once statements are published and at least one deliverable is accepting their uploads. */
export function shouldShowProblemStatementReminder(input: {
	round: RoundId;
	membership: ProblemStatementMembership;
	isPublished: boolean;
	isSubmissionOpen: boolean;
	deliverables: { isOpen: boolean; requiresTrack: boolean }[];
}) {
	if (!input.isPublished || !isAdmittedToProblemStatementRound(input.round, input.membership)) return false;
	const track = input.membership.team?.assignedTrack;
	return input.deliverables.some((deliverable) => resolveSubmissionAvailability({
		roundOpen: input.isSubmissionOpen,
		deliverableOpen: deliverable.isOpen,
		requiresTrack: deliverable.requiresTrack,
		trackAssigned: track != null,
		trackOpen: track?.isSubmissionOpen,
	}).isOpen);
}

// Keep the previous PDF available until the verified replacement is persisted.
export async function completeProblemStatementUpload(input: {
	objectKey: string;
	previousObjectKey: string | null;
	fileSize: number;
}, operations: {
	head: () => Promise<{ ContentLength?: number; ContentType?: string }>;
	persist: () => Promise<unknown>;
	delete: (key: string) => Promise<unknown>;
}) {
	const bestEffortDelete = async (key: string) => {
		try { await operations.delete(key); } catch { /* Persisted metadata survives R2 cleanup failures. */ }
	};
	let object;
	try {
		object = await operations.head();
	} catch {
		throw new TRPCError({ code: "BAD_REQUEST", message: "UPLOAD_NOT_FOUND" });
	}
	if (object.ContentLength !== input.fileSize || object.ContentType !== "application/pdf") {
		if (input.previousObjectKey !== input.objectKey) await bestEffortDelete(input.objectKey);
		throw new TRPCError({ code: "BAD_REQUEST", message: "UPLOAD_MISMATCH" });
	}
	try {
		await operations.persist();
	} catch (error) {
		if (input.previousObjectKey !== input.objectKey) await bestEffortDelete(input.objectKey);
		throw error;
	}
	if (input.previousObjectKey && input.previousObjectKey !== input.objectKey) {
		await bestEffortDelete(input.previousObjectKey);
	}
}
