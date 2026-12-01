import { z } from "zod";

/**
 * Client-safe round configuration types and schemas. Rounds are rows in the
 * `rounds` table; nothing here may import the database.
 */

export type RoundId = string;
export const roundIdSchema = z.string().trim().min(1).max(128);
export const roundSlugSchema = z.string().trim().toLowerCase()
	.regex(/^[a-z0-9][a-z0-9.-]{0,63}$/, "INVALID_ROUND_SLUG");

export type Locale = "en" | "vi";
export const localizedTextSchema = z.object({
	en: z.string().trim().min(1).max(160),
	vi: z.string().trim().min(1).max(160),
});
export type LocalizedText = z.infer<typeof localizedTextSchema>;

/** Optional longer copy; blank values in both languages are stored as null. */
export const optionalLocalizedTextSchema = z.object({
	en: z.string().trim().max(600),
	vi: z.string().trim().max(600),
}).nullable().default(null).transform((value) => value && (value.en || value.vi) ? value : null);

export function localize(text: LocalizedText | null | undefined, locale: string) {
	if (!text) return "";
	return locale === "vi" ? text.vi || text.en : text.en || text.vi;
}

export const trackModes = ["none", "admin_assign", "ranked_preferences"] as const;
export type TrackMode = (typeof trackModes)[number];

export const admissionKinds = ["open_registration", "application", "promotion"] as const;
export type AdmissionKind = (typeof admissionKinds)[number];

export const roundFlags = [
	"admissionOpen",
	"submissionOpen",
	"isEnded",
	"dashboardVisible",
	"problemStatementPublished",
] as const;
export type RoundFlag = (typeof roundFlags)[number];

export const fieldRequirements = ["off", "optional", "required"] as const;
export type FieldRequirement = (typeof fieldRequirements)[number];

export const customFieldTypes = ["text", "textarea", "url", "select"] as const;
export type CustomFieldType = (typeof customFieldTypes)[number];

export const customFieldSchema = z.object({
	key: z.string().trim().regex(/^[a-z][a-z0-9_]{0,39}$/, "INVALID_FIELD_KEY"),
	label: localizedTextSchema,
	type: z.enum(customFieldTypes),
	scope: z.enum(["team", "member"]),
	required: z.boolean(),
	options: z.array(z.object({
		value: z.string().trim().min(1).max(80),
		label: localizedTextSchema,
	})).max(30).default([]),
}).superRefine((field, context) => {
	if (field.type === "select" && field.options.length < 2) {
		context.addIssue({ code: "custom", path: ["options"], message: "SELECT_NEEDS_OPTIONS" });
	}
	if (new Set(field.options.map((option) => option.value)).size !== field.options.length) {
		context.addIssue({ code: "custom", path: ["options"], message: "DUPLICATE_OPTION_VALUES" });
	}
});
export type CustomField = z.infer<typeof customFieldSchema>;

export const MAX_PROOFS_PER_MEMBER = 10;

/** What a registration or application form collects. Stored in round_admission_paths.form. */
export const admissionFormSchema = z.object({
	memberPhone: z.enum(fieldRequirements).default("off"),
	memberFacebook: z.enum(fieldRequirements).default("off"),
	cv: z.boolean().default(false),
	proofs: z.object({
		enabled: z.boolean().default(false),
		maxPerMember: z.number().int().min(1).max(MAX_PROOFS_PER_MEMBER).default(MAX_PROOFS_PER_MEMBER),
		minMembers: z.number().int().min(0).max(10).default(0),
	}).default({ enabled: false, maxPerMember: MAX_PROOFS_PER_MEMBER, minMembers: 0 }),
	awarenessSource: z.boolean().default(true),
	preferences: z.boolean().default(false),
	gmailOnly: z.boolean().default(true),
	customFields: z.array(customFieldSchema).max(20).default([])
		.refine((fields) => new Set(fields.map((field) => field.key)).size === fields.length, "DUPLICATE_FIELD_KEYS"),
});
export type AdmissionForm = z.infer<typeof admissionFormSchema>;

export function parseAdmissionForm(value: unknown): AdmissionForm {
	const parsed = admissionFormSchema.safeParse(value ?? {});
	return parsed.success ? parsed.data : admissionFormSchema.parse({});
}

/** File types a deliverable may accept, keyed by extension. */
export const submissionFileTypes = {
	pdf: "application/pdf",
	pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
	docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	zip: "application/zip",
	png: "image/png",
	jpg: "image/jpeg",
	mp4: "video/mp4",
} as const;
export type SubmissionFileType = keyof typeof submissionFileTypes;
export const submissionFileTypeKeys = Object.keys(submissionFileTypes) as SubmissionFileType[];

export function submissionAccept(types: readonly string[]) {
	return types.flatMap((type) => type in submissionFileTypes
		? [`.${type}`, submissionFileTypes[type as SubmissionFileType]]
		: []).join(",");
}

export function submissionFileType(filename: string, accepted: readonly string[]): SubmissionFileType | null {
	const extension = filename.slice(filename.lastIndexOf(".") + 1).toLowerCase();
	const normalized = extension === "jpeg" ? "jpg" : extension;
	return accepted.includes(normalized) && normalized in submissionFileTypes
		? normalized as SubmissionFileType
		: null;
}

export const MAX_DELIVERABLE_ATTEMPTS = 20;

export type PreferenceStatus = "not_submitted" | "submitted" | "assigned";

export function preferenceStatusOf(entry: { trackId: string | null; preferenceSubmittedAt: Date | string | null }): PreferenceStatus {
	if (entry.trackId) return "assigned";
	return entry.preferenceSubmittedAt ? "submitted" : "not_submitted";
}
