import archiver from "archiver";
import { PassThrough, type Readable } from "node:stream";

export type ArchiveEntry = { name: string; open: (signal: AbortSignal) => Promise<Readable> };
export type ArchiveUpload = {
	done: () => Promise<unknown>;
	abort: () => Promise<unknown>;
	/** Bytes the storage service has accepted so far. */
	uploadedBytes: () => number;
};

/**
 * Streams entries into a ZIP while uploading it, and returns the archive size.
 *
 * Every step races against `failure`. Archiver emits no event for a pending entry after `abort()`, so
 * waiting on the entry alone would hang forever when the upload fails or stops reading.
 */
export async function uploadArchive(
	entries: ArchiveEntry[],
	startUpload: (body: Readable) => ArchiveUpload,
	stallTimeoutMs: number,
) {
	const output = new PassThrough();
	const zip = archiver("zip", { zlib: { level: 0 } });
	const controller = new AbortController();
	let current: Readable | undefined;

	let fail!: (error: unknown) => void;
	const failure = new Promise<never>((_, reject) => { fail = reject; });
	failure.catch(() => undefined);
	zip.on("error", fail);
	output.on("error", fail);
	zip.pipe(output);

	const upload = startUpload(output);
	const uploaded = upload.done();
	uploaded.catch(fail);

	let lastProgress = -1;
	const watchdog = setInterval(() => {
		const progress = zip.pointer() + upload.uploadedBytes();
		if (progress === lastProgress) fail(new Error(`The archive made no progress for ${Math.round(stallTimeoutMs / 1000)} seconds.`));
		lastProgress = progress;
	}, stallTimeoutMs);

	try {
		for (const entry of entries) {
			const input = await Promise.race([entry.open(controller.signal), failure]);
			current = input;
			input.on("error", fail);
			const added = new Promise<void>((resolve) => zip.once("entry", () => resolve()));
			zip.append(input, { name: entry.name });
			await Promise.race([added, failure]);
		}
		await Promise.race([zip.finalize(), failure]);
		await Promise.race([uploaded, failure]);
		return zip.pointer();
	} catch (error) {
		controller.abort();
		zip.abort();
		current?.destroy();
		output.destroy();
		void upload.abort().catch(() => undefined);
		throw error;
	} finally {
		clearInterval(watchdog);
	}
}
