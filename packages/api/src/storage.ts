import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@masc-landing/env/server";
import { TRPCError } from "@trpc/server";

import { attachmentContentDisposition } from "./submission-files";

export const URL_EXPIRY_SECONDS = 300;
const OFFICE_PREVIEW_EXPIRY_SECONDS = 60 * 60;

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
	const disposition = options.disposition ?? "attachment";
	const isOfficePreview = disposition === "inline" && /\.(docx?|xlsx?|pptx?)$/i.test(filename);
	const url = await getSignedUrl(s3, new GetObjectCommand({
		Bucket: env.R2_BUCKET,
		Key: key,
		...(options.contentType ? { ResponseContentType: options.contentType } : {}),
		ResponseContentDisposition: disposition === "attachment"
			? attachmentContentDisposition(filename)
			: `inline; filename="${filename.replace(/[^a-zA-Z0-9._ -]/g, "_")}"`,
	}), { expiresIn: isOfficePreview ? OFFICE_PREVIEW_EXPIRY_SECONDS : URL_EXPIRY_SECONDS });
	return isOfficePreview
		? `https://view.officeapps.live.com/op/embed.aspx?${new URLSearchParams({ src: url })}`
		: url;
}

/** Confirms an uploaded object exists and matches the declared size and type. */
export async function verifyUpload(key: string, fileSize: number, mimeType: string) {
	let object;
	try {
		object = await s3.send(new HeadObjectCommand({ Bucket: env.R2_BUCKET, Key: key }));
	} catch {
		throw new TRPCError({ code: "BAD_REQUEST", message: "UPLOAD_NOT_FOUND" });
	}
	if (object.ContentLength !== fileSize || object.ContentType !== mimeType) {
		throw new TRPCError({ code: "BAD_REQUEST", message: "UPLOAD_MISMATCH" });
	}
}

export async function deleteObject(key: string) {
	await s3.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: key }));
}

export async function bestEffortDelete(keys: string | string[]) {
	await Promise.all([keys].flat().map(async (key) => {
		try { await deleteObject(key); } catch { /* Bucket lifecycle rules clean up abandoned objects. */ }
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
