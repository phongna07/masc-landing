import type { SubmissionFileType } from "./rounds";

function sanitizeFilenameComponent(value: string) {
	return value.trim().replace(/[<>:"/\\|?*\u0000-\u001F\u007F]/g, "_");
}

export function roundSubmissionFilename(teamName: string, label: string, extension: SubmissionFileType) {
	return `MASC'26_${sanitizeFilenameComponent(teamName)}_${sanitizeFilenameComponent(label)}.${extension}`;
}

export function roundSubmissionArchiveFilename(label: string) {
	return `MASC'26_${sanitizeFilenameComponent(label)}s.zip`;
}

function encodeRfc5987Value(value: string) {
	return encodeURIComponent(value).replace(/['()*]/g, (character) =>
		`%${character.charCodeAt(0).toString(16).toUpperCase()}`,
	);
}

export function attachmentContentDisposition(filename: string) {
	const safeFilename = sanitizeFilenameComponent(filename);
	const asciiFallback = safeFilename.replace(/[^\x20-\x7E]|["\\]/g, "_");
	return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodeRfc5987Value(safeFilename)}`;
}
