import { db } from "@masc-landing/db";
import { roundEntryFiles } from "@masc-landing/db/schema/index";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { roundIdSchema } from "../../rounds";
import { createDownloadUrl } from "../../storage";

export const idSchema = z.string().trim().min(1).max(128);
export const roundInput = z.object({ round: roundIdSchema });
export const teamInput = roundInput.extend({ teamId: idSchema });
export const pageInput = z.object({
	page: z.number().int().min(0).max(100_000).default(0),
	search: z.string().trim().max(100).default(""),
});
export const deliverableInput = z.object({ deliverableId: idSchema });
export const fileUrlInput = z.object({
	teamId: idSchema,
	fileId: idSchema,
	disposition: z.enum(["inline", "attachment"]).default("inline"),
});

export async function fileUrl(input: z.infer<typeof fileUrlInput>) {
	const [file] = await db.select().from(roundEntryFiles)
		.where(and(eq(roundEntryFiles.id, input.fileId), eq(roundEntryFiles.entryId, input.teamId))).limit(1);
	if (!file) throw new TRPCError({ code: "NOT_FOUND", message: "FILE_NOT_FOUND" });
	return {
		url: await createDownloadUrl(file.objectKey, file.originalFilename, {
			disposition: input.disposition,
			contentType: file.mimeType,
		}),
	};
}
