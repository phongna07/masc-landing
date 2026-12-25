import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { test } from "node:test";
import { type ArchiveUpload, uploadArchive } from "./archive-upload";

const entry = (name: string, size = 1024) => ({ name, open: async () => Readable.from([Buffer.alloc(size, 1)]) });
const isAborted: ArchiveUpload["abort"] = async () => undefined;

/** An upload that reads everything, like the real one. */
function collect(chunks: Buffer[]) {
	return (body: Readable): ArchiveUpload => {
		let bytes = 0;
		const read = (async () => { for await (const chunk of body) { chunks.push(chunk as Buffer); bytes += (chunk as Buffer).length; } })();
		return { done: () => read, abort: isAborted, uploadedBytes: () => bytes };
	};
}

test("a successful archive contains every entry and reports its size", async () => {
	const chunks: Buffer[] = [];
	const size = await uploadArchive([entry("one.pdf"), entry("two.pdf")], collect(chunks), 5_000);
	const zip = Buffer.concat(chunks);
	assert.equal(zip.length, size);
	assert.ok(zip.includes("one.pdf") && zip.includes("two.pdf"));
});

test("an upload that fails partway ends the job instead of hanging", { timeout: 5_000 }, async () => {
	const failure = new Error("R2 rejected the part");
	await assert.rejects(uploadArchive([entry("one.pdf"), entry("large.pdf", 5 * 1024 * 1024), entry("three.pdf")], () => ({
		// Never reads the body, so the archive stream fills up and blocks.
		done: () => new Promise((_, reject) => setTimeout(() => reject(failure), 50)),
		abort: isAborted, uploadedBytes: () => 0,
	}), 60_000), failure);
});

test("a stalled upload is stopped by the timeout", { timeout: 5_000 }, async () => {
	await assert.rejects(uploadArchive([entry("large.pdf", 5 * 1024 * 1024)], () => ({
		done: () => new Promise(() => undefined), abort: () => new Promise(() => undefined), uploadedBytes: () => 0,
	}), 100), /no progress/);
});

test("a stalled download is stopped by the timeout", { timeout: 5_000 }, async () => {
	let aborted = false;
	await assert.rejects(uploadArchive([{ name: "stuck.pdf", open: (signal) => new Promise(() => {
		signal.addEventListener("abort", () => { aborted = true; });
	}) }], collect([]), 100), /no progress/);
	assert.equal(aborted, true);
});

test("a source file that breaks partway fails the job", { timeout: 5_000 }, async () => {
	await assert.rejects(uploadArchive([{ name: "broken.pdf", open: async () => new Readable({
		read() { this.destroy(new Error("connection reset")); },
	}) }], collect([]), 5_000), /connection reset/);
});
