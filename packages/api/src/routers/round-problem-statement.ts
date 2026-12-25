import { db } from "@masc-landing/db";
import { roundDocuments, roundTracks } from "@masc-landing/db/schema/index";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";

import { adminAreaProcedure, freshProtectedProcedure, router } from "../index";
import { getRoundMembership } from "../registration-memberships";
import {
	completeProblemStatementUpload,
	isAdmittedToProblemStatementRound,
	problemStatementFileSchema,
} from "../round-problem-statements";
import { requireRoundRow } from "../round-store";
import { roundIdSchema } from "../rounds";
import { acceptUpload, bestEffortDelete, createDownloadUrl, createUploadUrl, deleteObject, stagingKey, URL_EXPIRY_SECONDS } from "../storage";

const overviewProcedure = adminAreaProcedure("overview");
const trackIdSchema = z.string().trim().min(1).max(128).nullable().default(null);
const documentInput = z.object({ round: roundIdSchema, trackId: trackIdSchema });

function objectKey(round: string, trackId: string | null, uploadId: string) {
	return trackId
		? `round-${round}-problem-statements/${trackId}/${uploadId}.pdf`
		: `round-${round}-problem-statements/${uploadId}.pdf`;
}

async function documentFor(round: string, trackId: string | null) {
	const [document] = await db.select().from(roundDocuments).where(and(
		eq(roundDocuments.roundId, round),
		trackId ? eq(roundDocuments.trackId, trackId) : isNull(roundDocuments.trackId),
	)).limit(1);
	return document ?? null;
}

async function requireTrackInRound(round: string, trackId: string | null) {
	if (!trackId) return;
	const [track] = await db.select({ id: roundTracks.id }).from(roundTracks)
		.where(and(eq(roundTracks.id, trackId), eq(roundTracks.roundId, round))).limit(1);
	if (!track) throw new TRPCError({ code: "NOT_FOUND", message: "TRACK_NOT_FOUND" });
}

function metadata(document: typeof roundDocuments.$inferSelect | null | undefined) {
	return document ? { originalFilename: document.originalFilename, fileSize: document.fileSize } : null;
}

/** Documents an approved team may read for a round: the round statement and its assigned track's statement. */
async function visibleDocuments(user: { id: string; email: string }, round: string) {
	const membership = await getRoundMembership(user, round);
	if (!isAdmittedToProblemStatementRound(round, membership)) {
		throw new TRPCError({ code: "FORBIDDEN", message: "TEAM_NOT_APPROVED" });
	}
	const roundRow = await requireRoundRow(round);
	if (!roundRow.problemStatementPublished || !membership.registered) return { roundDocument: null, trackDocument: null };
	const track = membership.team.assignedTrack;
	const [roundDocument, trackDocument, trackRow] = await Promise.all([
		documentFor(round, null),
		track ? documentFor(round, track.id) : Promise.resolve(null),
		track ? db.select({ name: roundTracks.name, description: roundTracks.description }).from(roundTracks)
			.where(eq(roundTracks.id, track.id)).limit(1).then(([row]) => row ?? null) : Promise.resolve(null),
	]);
	return { roundDocument, trackDocument, trackRow };
}

export const roundProblemStatementRouter = router({
	adminList: overviewProcedure.input(z.object({ round: roundIdSchema })).query(async ({ input }) => {
		const [documents, tracks] = await Promise.all([
			db.select().from(roundDocuments).where(eq(roundDocuments.roundId, input.round)),
			db.select({ id: roundTracks.id, name: roundTracks.name }).from(roundTracks)
				.where(eq(roundTracks.roundId, input.round)).orderBy(asc(roundTracks.displayOrder), asc(roundTracks.createdAt)),
		]);
		return {
			roundDocument: metadata(documents.find((document) => document.trackId === null)),
			tracks: tracks.map((track) => ({
				...track,
				document: metadata(documents.find((document) => document.trackId === track.id)),
			})),
		};
	}),
	createUploadUrl: overviewProcedure.input(problemStatementFileSchema).mutation(async ({ ctx, input }) => {
		await requireRoundRow(input.round);
		await requireTrackInRound(input.round, input.trackId);
		const uploadId = crypto.randomUUID();
		const uploadUrl = await createUploadUrl(stagingKey(ctx.session.user.id, uploadId), input.mimeType, input.fileSize);
		return { uploadId, uploadUrl, expiresIn: URL_EXPIRY_SECONDS };
	}),
	replace: overviewProcedure.input(problemStatementFileSchema.extend({ uploadId: z.uuid() })).mutation(async ({ ctx, input }) => {
		await requireTrackInRound(input.round, input.trackId);
		const key = objectKey(input.round, input.trackId, input.uploadId);
		const existing = await documentFor(input.round, input.trackId);
		if (existing?.objectKey === key) return { success: true };
		const staged = stagingKey(ctx.session.user.id, input.uploadId);
		await acceptUpload({ staged, key, fileSize: input.fileSize, mimeType: input.mimeType });
		const values = {
			objectKey: key, originalFilename: input.filename, mimeType: input.mimeType,
			fileSize: input.fileSize, updatedAt: new Date(),
		};
		await completeProblemStatementUpload({ objectKey: key, previousObjectKey: existing?.objectKey ?? null }, {
			persist: () => existing
				? db.update(roundDocuments).set(values).where(eq(roundDocuments.id, existing.id))
				: db.insert(roundDocuments).values({ ...values, roundId: input.round, trackId: input.trackId }),
			delete: deleteObject,
		});
		await bestEffortDelete(staged);
		return { success: true };
	}),
	remove: overviewProcedure.input(documentInput).mutation(async ({ input }) => {
		const existing = await documentFor(input.round, input.trackId);
		if (existing) {
			await db.delete(roundDocuments).where(eq(roundDocuments.id, existing.id));
			try { await deleteObject(existing.objectKey); } catch { /* Removal survives R2 cleanup failure. */ }
		}
		return { success: true };
	}),
	createAdminDownloadUrl: overviewProcedure.input(documentInput).mutation(async ({ input }) => {
		const document = await documentFor(input.round, input.trackId);
		if (!document) throw new TRPCError({ code: "NOT_FOUND", message: "PROBLEM_STATEMENT_NOT_FOUND" });
		return { downloadUrl: await createDownloadUrl(document.objectKey, document.originalFilename, { contentType: "application/pdf" }) };
	}),
	current: freshProtectedProcedure.input(z.object({ round: roundIdSchema })).query(async ({ ctx, input }) => {
		const { roundDocument, trackDocument, trackRow } = await visibleDocuments(ctx.session.user, input.round);
		const preview = async (document: typeof roundDocuments.$inferSelect) => ({
			originalFilename: document.originalFilename,
			fileSize: document.fileSize,
			previewUrl: await createDownloadUrl(document.objectKey, document.originalFilename,
				{ disposition: "inline", contentType: "application/pdf" }),
		});
		return {
			roundDocument: roundDocument ? await preview(roundDocument) : null,
			trackDocument: trackDocument ? {
				...await preview(trackDocument),
				trackName: trackRow?.name ?? "",
				description: trackRow?.description ?? null,
			} : null,
		};
	}),
});
