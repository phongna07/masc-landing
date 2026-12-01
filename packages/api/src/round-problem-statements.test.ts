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

const replacement = { objectKey: "new.pdf", previousObjectKey: "old.pdf", fileSize: 42 };

test("a replacement is verified and saved before deleting the old PDF", async () => {
	const events: string[] = [];
	await completeProblemStatementUpload(replacement, {
		head: async () => { events.push("head"); return { ContentLength: 42, ContentType: "application/pdf" }; },
		persist: async () => { events.push("persist"); },
		delete: async (key) => { events.push(`delete:${key}`); },
	});
	assert.deepEqual(events, ["head", "persist", "delete:old.pdf"]);
});

test("missing uploads never update metadata or remove the previous PDF", async () => {
	await assert.rejects(completeProblemStatementUpload(replacement, {
		head: async () => { throw new Error("Not found"); },
		persist: async () => { assert.fail("must not persist a missing upload"); },
		delete: async () => { assert.fail("must not remove the previous PDF"); },
	}), { message: "UPLOAD_NOT_FOUND", code: "BAD_REQUEST" });
});

test("R2 metadata mismatches remove only the invalid new upload", async () => {
	for (const object of [{ ContentLength: 41, ContentType: "application/pdf" }, { ContentLength: 42, ContentType: "text/plain" }, {}]) {
		const deleted: string[] = [];
		await assert.rejects(completeProblemStatementUpload(replacement, {
			head: async () => object,
			persist: async () => { assert.fail("must not persist an invalid upload"); },
			delete: async (key) => { deleted.push(key); },
		}), { message: "UPLOAD_MISMATCH", code: "BAD_REQUEST" });
		assert.deepEqual(deleted, ["new.pdf"]);
	}
});

test("database failure preserves the old statement and cleans up the replacement", async () => {
	const deleted: string[] = [];
	const failure = new Error("Database unavailable");
	await assert.rejects(completeProblemStatementUpload(replacement, {
		head: async () => ({ ContentLength: 42, ContentType: "application/pdf" }),
		persist: async () => { throw failure; },
		delete: async (key) => { deleted.push(key); },
	}), failure);
	assert.deepEqual(deleted, ["new.pdf"]);
});

test("cleanup failure does not undo a successful replacement or hide the original database error", async () => {
	const operations = {
		head: async () => ({ ContentLength: 42, ContentType: "application/pdf" }),
		persist: async () => {},
		delete: async () => { throw new Error("R2 unavailable"); },
	};
	await completeProblemStatementUpload(replacement, operations);
	await assert.rejects(completeProblemStatementUpload(replacement, { ...operations, persist: async () => { throw new Error("Database failure"); } }),
		{ message: "Database failure" });
});

test("retrying finalization cannot clean up the currently persisted object", async () => {
	await assert.rejects(completeProblemStatementUpload({ ...replacement, previousObjectKey: "new.pdf" }, {
		head: async () => ({ ContentLength: 42, ContentType: "application/pdf" }),
		persist: async () => { throw new Error("Database failure"); },
		delete: async () => { assert.fail("must not remove the current PDF"); },
	}), { message: "Database failure" });
});
