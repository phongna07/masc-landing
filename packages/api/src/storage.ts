import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, type HeadObjectCommandOutput, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@masc-landing/env/server";
import { TRPCError } from "@trpc/server";

import { attachmentContentDisposition } from "./submission-files";

export const URL_EXPIRY_SECONDS = 300;
/** Browser uploads land here first. Everything under this prefix is disposable; see maintenance.ts. */
export const STAGING_PREFIX = "uploads-staging/";

export const s3 = new S3Client({
	region: "auto",
	endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
	credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
});

export async function createUploadUrl(key: string, contentType: string, contentLength: number) {
	return getSignedUrl(s3, new PutObjectCommand({
		Bucket: env.R2_BUCKET, Key: key, ContentType: contentType, ContentLength: contentLength,
	}), { expiresIn: URL_EXPIRY_SECONDS });
}

export async function createDownloadUrl(key: string, filename: string, options: {
	disposition?: "inline" | "attachment";
	contentType?: string;
} = {}) {
	// Browsers cannot show Office files, and an online viewer would send personal documents to a third party.
	const disposition = /\.(docx?|xlsx?|pptx?)$/i.test(filename) ? "attachment" : options.disposition ?? "attachment";
	return getSignedUrl(s3, new GetObjectCommand({
		Bucket: env.R2_BUCKET,
		Key: key,
		...(options.contentType ? { ResponseContentType: options.contentType } : {}),
		ResponseContentDisposition: disposition === "attachment"
			? attachmentContentDisposition(filename)
			: `inline; filename="${filename.replace(/[^a-zA-Z0-9._ -]/g, "_")}"`,
	}), { expiresIn: URL_EXPIRY_SECONDS });
}

/** Where a browser upload waits until it is accepted. `owner` is the user or team allowed to finalize it. */
export function stagingKey(owner: string, uploadId: string) {
	return `${STAGING_PREFIX}${owner}/${uploadId}`;
}

/**
 * Copies a verified upload to its permanent key.
 *
 * The permanent key must be unique to the current request. That way, undoing a failed request can
 * only remove its own copy, never a file that an earlier successful request already saved.
 */
export async function acceptUpload(input: { staged: string; key: string; fileSize: number; mimeType: string }) {
	let object: HeadObjectCommandOutput;
	try {
		object = await s3.send(new HeadObjectCommand({ Bucket: env.R2_BUCKET, Key: input.staged }));
	} catch {
		throw new TRPCError({ code: "BAD_REQUEST", message: "UPLOAD_NOT_FOUND" });
	}
	if (object.ContentLength !== input.fileSize || object.ContentType !== input.mimeType) {
		throw new TRPCError({ code: "BAD_REQUEST", message: "UPLOAD_MISMATCH" });
	}
	await s3.send(new CopyObjectCommand({
		Bucket: env.R2_BUCKET,
		Key: input.key,
		CopySource: `${env.R2_BUCKET}/${input.staged.split("/").map(encodeURIComponent).join("/")}`,
		// The upload URL stays valid for a few minutes, so refuse a file replaced after the check above.
		...(object.ETag ? { CopySourceIfMatch: object.ETag } : {}),
	}));
}

export async function deleteObject(key: string) {
	await s3.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: key }));
}

export async function bestEffortDelete(keys: string | string[]) {
	await Promise.all([keys].flat().map(async (key) => {
		try { await deleteObject(key); } catch { /* A leftover object is harmless; the request must not fail because of it. */ }
	}));
}

export function isUniqueViolation(error: unknown) {
	let current = error;
	for (let depth = 0; depth < 4; depth += 1) {
		if (typeof current !== "object" || current === null) return false;
		if ("code" in current && current.code === "23505") return true;
		current = "cause" in current ? current.cause : null;
	}
	return false;
}
