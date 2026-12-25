import assert from "node:assert/strict";
import test from "node:test";

import { MAX_PROBLEM_STATEMENT_FILE_SIZE } from "./round-one-problem-statements";
import { completeProblemStatementUpload, isAdmittedToProblemStatementRound, problemStatementFileSchema, shouldShowProblemStatementReminder } from "./round-problem-statements";
import type { RoundId } from "./rounds";

const file = { round: "2", filename: "statement.pdf", mimeType: "application/pdf", fileSize: 1 };
const membership = (round: RoundId, status: "pending" | "approved" | "rejected" = "approved") => ({
	registered: true, round, team: { status, assignedTrack: null as { isSubmissionOpen: boolean } | null },
});
const deliverable = { isOpen: true, requiresTrack: false };

test("problem statements accept any round, optional tracks, and the inclusive 200 MiB boundary", () => {
	for (const round of ["0.5", "2", "custom-round"]) {
		for (const fileSize of [1, MAX_PROBLEM_STATEMENT_FILE_SIZE]) {
			assert.equal(problemStatementFileSchema.safeParse({ ...file, round, fileSize, filename: "STATEMENT.PDF" }).success, true);
		}
	}
	assert.equal(problemStatementFileSchema.parse(file).trackId, null);
	assert.equal(problemStatementFileSchema.parse({ ...file, trackId: "track" }).trackId, "track");
});

test("uploads reject empty rounds, extensions, MIME types, and invalid sizes", () => {
	for (const invalid of [
		{ round: "" },
		{ filename: "statement.txt" }, { filename: "statement.pdf.exe" }, { filename: "" },
		{ mimeType: "text/plain" }, { mimeType: "" },
		{ fileSize: 0 }, { fileSize: -1 }, { fileSize: 1.5 }, { fileSize: MAX_PROBLEM_STATEMENT_FILE_SIZE + 1 },
	]) {
		assert.equal(problemStatementFileSchema.safeParse({ ...file, ...invalid }).success, false);
	}
});

test("approved membership must match the requested round", () => {
	for (const round of ["0.5", "2", "5"]) {
		assert.equal(isAdmittedToProblemStatementRound(round, membership(round)), true);
		for (const status of ["pending", "rejected"] as const) {
			assert.equal(isAdmittedToProblemStatementRound(round, membership(round, status)), false);
		}
		assert.equal(isAdmittedToProblemStatementRound(round, { registered: false, round }), false);
		assert.equal(isAdmittedToProblemStatementRound(round, membership(round === "2" ? "3" : "2")), false);
	}
});

test("track documents additionally require an assigned track", () => {
	const assigned = { ...membership("1"), team: { status: "approved" as const, assignedTrack: { isSubmissionOpen: false } } };
	assert.equal(isAdmittedToProblemStatementRound("1", membership("1"), { requiresTrack: true }), false);
	assert.equal(isAdmittedToProblemStatementRound("1", assigned, { requiresTrack: true }), true);
});

test("reminders require publication, an open deliverable, and approved membership", () => {
	for (const isPublished of [false, true]) {
		for (const isSubmissionOpen of [false, true]) {
			for (const status of ["pending", "approved", "rejected"] as const) {
				assert.equal(shouldShowProblemStatementReminder({ round: "2", membership: membership("2", status), isPublished,
					isSubmissionOpen, deliverables: [deliverable] }), isPublished && isSubmissionOpen && status === "approved");
			}
		}
	}
	const input = { round: "2", membership: membership("2"), isPublished: true, isSubmissionOpen: true };
	assert.equal(shouldShowProblemStatementReminder({ ...input, deliverables: [] }), false);
	assert.equal(shouldShowProblemStatementReminder({ ...input, deliverables: [{ ...deliverable, isOpen: false }] }), false);
	assert.equal(shouldShowProblemStatementReminder({ ...input, membership: { registered: false, round: "2" }, deliverables: [deliverable] }), false);
});

test("track-bound reminders require the assigned track to be open", () => {
	for (const trackOpen of [false, true]) {
		const team = { status: "approved" as const, assignedTrack: { isSubmissionOpen: trackOpen } };
		assert.equal(shouldShowProblemStatementReminder({ round: "1", membership: { ...membership("1"), team },
			isPublished: true, isSubmissionOpen: true, deliverables: [{ isOpen: true, requiresTrack: true }] }), trackOpen);
	}
});

const replacement = { objectKey: "new.pdf", previousObjectKey: "old.pdf" };

test("a replacement is saved before deleting the old PDF", async () => {
	const events: string[] = [];
	await completeProblemStatementUpload(replacement, {
		persist: async () => { events.push("persist"); },
		delete: async (key) => { events.push(`delete:${key}`); },
	});
	assert.deepEqual(events, ["persist", "delete:old.pdf"]);
});

test("a failed save deletes nothing, because it may have been saved without a reply", async () => {
	const failure = new Error("Database unavailable");
	await assert.rejects(completeProblemStatementUpload(replacement, {
		persist: async () => { throw failure; },
		delete: async () => { assert.fail("must not delete either PDF"); },
	}), failure);
});

test("cleanup failure does not undo a successful replacement", async () => {
	await completeProblemStatementUpload(replacement, {
		persist: async () => {},
		delete: async () => { throw new Error("R2 unavailable"); },
	});
});

test("saving the current object again never deletes it", async () => {
	await completeProblemStatementUpload({ ...replacement, previousObjectKey: "new.pdf" }, {
		persist: async () => {},
		delete: async () => { assert.fail("must not remove the current PDF"); },
	});
});
