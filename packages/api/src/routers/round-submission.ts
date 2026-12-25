import { db } from "@masc-landing/db";
import {
	roundEntries,
	roundEntryMembers,
	roundEntrySubmissions,
	rounds,
	roundTracks,
} from "@masc-landing/db/schema/index";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, or, sql } from "drizzle-orm";
import { z } from "zod";

import { freshProtectedProcedure, protectedProcedure, router } from "../index";
import { requireDeliverable, type DeliverableRow } from "../round-store";
import { submissionFileType, submissionFileTypes, type RoundId } from "../rounds";
import { resolveSubmissionAvailability } from "../submission-availability-policy";
import { roundSubmissionFilename } from "../submission-files";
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

const deliverableInput = z.object({ deliverableId: z.string().trim().min(1).max(128) });
const fileInput = deliverableInput.extend({
	filename: z.string().trim().min(1).max(255),
	mimeType: z.string().trim().min(1).max(160),
	fileSize: z.number().int().nonnegative().max(MAX_UPLOAD_LIMIT_BYTES),
});

export type RoundSubmissionStatus = "submitted" | "feedback" | null;
export type RoundSubmissionStatuses = Record<RoundId, RoundSubmissionStatus>;

function memberMatch(user: { id: string; email: string }) {
	return or(
		and(eq(roundEntries.captainId, user.id), eq(roundEntryMembers.isCaptain, true)),
		sql`lower(${roundEntryMembers.email}) = ${user.email.trim().toLowerCase()}`,
	);
}

/** Per round: "feedback" when any deliverable's latest attempt has published feedback, else "submitted" when anything was submitted. */
export async function getRoundSubmissionStatuses(user: { id: string; email: string }): Promise<RoundSubmissionStatuses> {
	const rows = await db.execute(sql`
		select latest.round_id, bool_or(latest.feedback_published) as has_feedback
		from (
			select distinct on (s.deliverable_id, s.entry_id) s.round_id, s.feedback_published
			from ${roundEntrySubmissions} s
			where s.entry_id in (
				select ${roundEntries.id} from ${roundEntries}
				inner join ${roundEntryMembers} on ${roundEntryMembers.entryId} = ${roundEntries.id}
				where ${memberMatch(user)}
			)
			order by s.deliverable_id, s.entry_id, s.attempt_number desc
		) latest
		group by latest.round_id
	`);
	return Object.fromEntries((rows.rows as { round_id: string; has_feedback: boolean }[])
		.map((row) => [row.round_id, row.has_feedback ? "feedback" : "submitted"]));
}

async function membershipFor(deliverable: DeliverableRow, user: { id: string; email: string }) {
	const [membership] = await db.select({
		memberId: roundEntryMembers.id,
		entryId: roundEntries.id,
		teamName: roundEntries.teamName,
		status: roundEntries.status,
		trackId: roundEntries.trackId,
		trackOpen: roundTracks.submissionOpen,
		roundOpen: rounds.submissionOpen,
	}).from(roundEntryMembers)
		.innerJoin(roundEntries, eq(roundEntryMembers.entryId, roundEntries.id))
		.innerJoin(rounds, eq(roundEntries.roundId, rounds.id))
		.leftJoin(roundTracks, eq(roundEntries.trackId, roundTracks.id))
		.where(and(eq(roundEntries.roundId, deliverable.roundId), memberMatch(user)))
		.limit(1);
	if (!membership) throw new TRPCError({ code: "FORBIDDEN", message: "TEAM_REQUIRED" });
	const availability = resolveSubmissionAvailability({
		roundOpen: membership.roundOpen,
		deliverableOpen: deliverable.isOpen && deliverable.archivedAt === null,
		requiresTrack: deliverable.requiresTrack,
		trackAssigned: membership.trackId !== null,
		trackOpen: membership.trackOpen ?? false,
	});
	return { ...membership, availability };
}

type SubmissionMembership = Awaited<ReturnType<typeof membershipFor>>;

function requireCanUpload(membership: SubmissionMembership) {
	if (membership.status !== "approved") throw new TRPCError({ code: "FORBIDDEN", message: "TEAM_NOT_APPROVED" });
	if (!membership.availability.isOpen) {
		throw new TRPCError({ code: "FORBIDDEN", message: membership.availability.reason });
	}
}

function validateFile(deliverable: DeliverableRow, file: { filename: string; mimeType: string }) {
	const type = submissionFileType(file.filename, deliverable.acceptedFileTypes);
	if (!type || submissionFileTypes[type] !== file.mimeType) {
		throw new TRPCError({ code: "BAD_REQUEST", message: "UNSUPPORTED_FILE" });
	}
	return type;
}

async function maxFileSizeFor(deliverable: DeliverableRow) {
	return deliverable.maxFileSize ?? (await getUploadLimits()).roundSubmission;
}

/** Uses a new id for every request, so requests never share an object. */
function objectKey(deliverable: DeliverableRow, entryId: string, filename: string) {
	return `round-${deliverable.roundId}/${deliverable.id}/${entryId}/${crypto.randomUUID()}/${filename}`;
}

/** A submission uses its upload id as its own id, which makes repeating a finished upload detectable. */
async function findFinalizedAttempt(uploadId: string, deliverableId: string, entryId: string) {
	const [submission] = await db.select({ attemptNumber: roundEntrySubmissions.attemptNumber }).from(roundEntrySubmissions)
		.where(and(eq(roundEntrySubmissions.id, uploadId), eq(roundEntrySubmissions.deliverableId, deliverableId),
			eq(roundEntrySubmissions.entryId, entryId))).limit(1);
	return submission?.attemptNumber ?? null;
}

async function attemptsUsed(deliverableId: string, entryId: string) {
	const [result] = await db.select({ value: sql<number>`coalesce(max(${roundEntrySubmissions.attemptNumber}), 0)` })
		.from(roundEntrySubmissions)
		.where(and(eq(roundEntrySubmissions.deliverableId, deliverableId), eq(roundEntrySubmissions.entryId, entryId)));
	return Number(result?.value ?? 0);
}

async function latestSubmission(deliverableId: string, entryId: string) {
	const [submission] = await db.select().from(roundEntrySubmissions)
		.where(and(eq(roundEntrySubmissions.deliverableId, deliverableId), eq(roundEntrySubmissions.entryId, entryId)))
		.orderBy(desc(roundEntrySubmissions.attemptNumber)).limit(1);
	return submission ?? null;
}

export const roundSubmissionRouter = router({
	statuses: protectedProcedure.query(({ ctx }) => getRoundSubmissionStatuses({
		id: ctx.session.user.id,
		email: ctx.session.user.email,
	})),
	current: protectedProcedure.input(deliverableInput).query(async ({ ctx, input }) => {
		const deliverable = await requireDeliverable(input.deliverableId);
		const membership = await membershipFor(deliverable, ctx.session.user);
		const isApproved = membership.status === "approved";
		const submission = await latestSubmission(deliverable.id, membership.entryId);
		const used = submission?.attemptNumber ?? 0;
		const isOpen = isApproved && membership.availability.isOpen;
		return {
			submission: submission ? {
				description: submission.description,
				originalFilename: submission.originalFilename,
				mimeType: submission.mimeType,
				fileSize: submission.fileSize,
				attemptNumber: submission.attemptNumber,
				feedback: submission.feedbackPublished ? submission.feedback : null,
				score: submission.feedbackPublished ? submission.score : null,
				createdAt: submission.createdAt,
				updatedAt: submission.updatedAt,
			} : null,
			isSubmissionOpen: isOpen,
			submissionClosedReason: isApproved ? membership.availability.reason : "TEAM_NOT_APPROVED" as const,
			attemptsUsed: used,
			attemptsRemaining: Math.max(deliverable.maxAttempts - used, 0),
			maxAttempts: deliverable.maxAttempts,
			maxFileSize: await maxFileSizeFor(deliverable),
			acceptedFileTypes: deliverable.acceptedFileTypes,
			canSubmit: isOpen && used < deliverable.maxAttempts,
		};
	}),
	createUploadUrl: freshProtectedProcedure.input(fileInput).mutation(async ({ ctx, input }) => {
		const deliverable = await requireDeliverable(input.deliverableId);
		const membership = await membershipFor(deliverable, ctx.session.user);
		requireCanUpload(membership);
		requireFileWithinUploadLimit(input.fileSize, await maxFileSizeFor(deliverable));
		if (await attemptsUsed(deliverable.id, membership.entryId) >= deliverable.maxAttempts) {
			throw new TRPCError({ code: "CONFLICT", message: "ATTEMPT_LIMIT_REACHED" });
		}
		validateFile(deliverable, input);
		const uploadId = crypto.randomUUID();
		const uploadUrl = await createUploadUrl(stagingKey(membership.entryId, uploadId), input.mimeType, input.fileSize);
		return { uploadId, uploadUrl, expiresIn: URL_EXPIRY_SECONDS };
	}),
	finalize: freshProtectedProcedure.input(fileInput.extend({ uploadId: z.uuid(), description: z.string().trim().max(5000) }))
		.mutation(async ({ ctx, input }) => {
			const deliverable = await requireDeliverable(input.deliverableId);
			const membership = await membershipFor(deliverable, ctx.session.user);
			const finalized = () => findFinalizedAttempt(input.uploadId, deliverable.id, membership.entryId);
			const earlierAttempt = await finalized();
			if (earlierAttempt !== null) return { success: true, attemptNumber: earlierAttempt };
			const type = validateFile(deliverable, input);
			requireCanUpload(membership);
			requireFileWithinUploadLimit(input.fileSize, await maxFileSizeFor(deliverable));
			const filename = roundSubmissionFilename(membership.teamName, deliverable.filenameLabel, type);
			const staged = stagingKey(membership.entryId, input.uploadId);
			const key = objectKey(deliverable, membership.entryId, filename);
			await acceptUpload({ staged, key, fileSize: input.fileSize, mimeType: input.mimeType });
			try {
				const inserted = await db.execute(sql`
					with next_attempt as (
						select coalesce(max(${roundEntrySubmissions.attemptNumber}), 0) + 1 as attempt_number
						from ${roundEntrySubmissions}
						where ${roundEntrySubmissions.deliverableId} = ${deliverable.id}
							and ${roundEntrySubmissions.entryId} = ${membership.entryId}
					)
					insert into ${roundEntrySubmissions} (id, round_id, deliverable_id, entry_id, attempt_number,
						submitted_by_member_id, description, object_key, original_filename, mime_type, file_size)
					select ${input.uploadId}, ${deliverable.roundId}, ${deliverable.id}, ${membership.entryId},
						next_attempt.attempt_number, ${membership.memberId}, ${input.description}, ${key}, ${filename},
						${input.mimeType}, ${input.fileSize}
					from next_attempt where next_attempt.attempt_number <= ${deliverable.maxAttempts}
					returning attempt_number
				`);
				if (inserted.rows.length === 0) throw new TRPCError({ code: "CONFLICT", message: "ATTEMPT_LIMIT_REACHED" });
				await bestEffortDelete(staged);
				return { success: true, attemptNumber: Number(inserted.rows[0]!.attempt_number) };
			} catch (error) {
				// Any other error can mean the save succeeded but its reply was lost, so the copy must stay.
				if (!(error instanceof TRPCError) && !isUniqueViolation(error)) throw error;
				await bestEffortDelete(key);
				if (error instanceof TRPCError) throw error;
				const concurrentAttempt = await finalized();
				if (concurrentAttempt !== null) return { success: true, attemptNumber: concurrentAttempt };
				throw new TRPCError({ code: "CONFLICT", message: "SUBMISSION_CONFLICT" });
			}
		}),
	createDownloadUrl: freshProtectedProcedure.input(deliverableInput).mutation(async ({ ctx, input }) => {
		const deliverable = await requireDeliverable(input.deliverableId);
		const membership = await membershipFor(deliverable, ctx.session.user);
		const submission = await latestSubmission(deliverable.id, membership.entryId);
		if (!submission) throw new TRPCError({ code: "NOT_FOUND", message: "SUBMISSION_NOT_FOUND" });
		return { downloadUrl: await createDownloadUrl(submission.objectKey, submission.originalFilename) };
	}),
	createPreviewUrl: freshProtectedProcedure.input(deliverableInput).mutation(async ({ ctx, input }) => {
		const deliverable = await requireDeliverable(input.deliverableId);
		const membership = await membershipFor(deliverable, ctx.session.user);
		const submission = await latestSubmission(deliverable.id, membership.entryId);
		if (!submission) throw new TRPCError({ code: "NOT_FOUND", message: "SUBMISSION_NOT_FOUND" });
		if (submission.mimeType !== "application/pdf") {
			throw new TRPCError({ code: "BAD_REQUEST", message: "UNSUPPORTED_PREVIEW" });
		}
		return {
			previewUrl: await createDownloadUrl(submission.objectKey, submission.originalFilename,
				{ disposition: "inline", contentType: "application/pdf" }),
		};
	}),
});

