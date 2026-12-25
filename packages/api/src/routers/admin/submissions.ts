import { db } from "@masc-landing/db";
import { pdfExportJobs, roundEntries, roundEntrySubmissions } from "@masc-landing/db/schema/index";
import { env } from "@masc-landing/env/server";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";

import { adminAreaProcedure } from "../../index";
import { loadEntries, loadRosters, requireEntry } from "../../round-entries";
import { requireDeliverable } from "../../round-store";
import { roundSubmissionArchiveFilename } from "../../submission-files";
import { createDownloadUrl } from "../../storage";
import { deliverableInput, idSchema } from "./shared";

const roundsProcedure = adminAreaProcedure("rounds");
const pdfExporterHealthUrl = env.PDF_EXPORTER_URL ? new URL("/health", env.PDF_EXPORTER_URL).toString() : null;
const submissionInput = z.object({ submissionId: idSchema });
const feedbackInput = submissionInput.extend({
	feedback: z.string().trim().min(1).max(100_000),
	score: z.number().finite().nonnegative().optional(),
});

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

export const submissionProcedures = {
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
};
