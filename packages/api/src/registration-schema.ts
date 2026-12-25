import { z } from "zod";

import { isEligibleBirthdate, isValidBirthdate } from "./registration";
import { type AdmissionForm, type CustomField, roundIdSchema } from "./rounds";

const emojiPattern = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]\uFE0F?\u20E3)/u;

export const containsEmoji = (value: string) => emojiPattern.test(value);

export const requiredText = (maximum: number) =>
  z.string().trim().min(1).max(maximum).refine((value) => !containsEmoji(value), {
    message: "EMOJI_NOT_ALLOWED",
  });
export const normalizedEmail = z.string().trim().toLowerCase().email().max(254);
const birthdate = z
  .string()
  .trim()
  .refine(isValidBirthdate, { message: "INVALID_BIRTHDATE" })
  .refine(isEligibleBirthdate, { message: "INELIGIBLE_BIRTHDATE" });
export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s()-]+$/)
  .refine((value) => {
    const digits = value.replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15;
  });

const facebookHostnames = ["facebook.com", "fb.com", "fb.me", "m.me", "messenger.com"] as const;
const maximumFacebookProfileUrlLength = 2048;

export function normalizeFacebookProfileUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maximumFacebookProfileUrlLength) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(candidate);
    const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
    const isFacebookHostname = facebookHostnames.some(
      (allowed) => hostname === allowed || hostname.endsWith(`.${allowed}`),
    );
    const hasProfilePath = url.pathname.split("/").some(Boolean);
    if (
      !isFacebookHostname ||
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username ||
      url.password ||
      !hasProfilePath
    ) return null;

    url.protocol = "https:";
    url.hostname = hostname;
    return url.toString();
  } catch {
    return null;
  }
}

export const facebookProfileUrlSchema = z.string().trim().min(1).max(maximumFacebookProfileUrlLength)
  .refine((value) => normalizeFacebookProfileUrl(value) !== null, { message: "INVALID_FACEBOOK_PROFILE_URL" })
  .transform((value) => normalizeFacebookProfileUrl(value)!);

export const awarenessSources = [
  "masc_fanpage",
  "masc_community_group",
  "other_facebook_group",
  "other_organization_fanpage",
  "media_ambassador",
] as const;
export type AwarenessSource = (typeof awarenessSources)[number];

export const awarenessSourcesRequiringDetail: readonly AwarenessSource[] = [
  "other_facebook_group",
  "other_organization_fanpage",
  "media_ambassador",
];

const awarenessSource = z.enum(awarenessSources);
const awarenessDetail = z.string().trim().max(200).refine((value) => !containsEmoji(value), {
  message: "EMOJI_NOT_ALLOWED",
}).optional();

const optionalText = z.string().trim().max(2048).optional();
const answersSchema = z.record(z.string().trim().min(1).max(40), z.string().max(5000))
	.refine((answers) => Object.keys(answers).length <= 40, "TOO_MANY_ANSWERS");

const registrationMemberSchema = z.object({
	fullName: requiredText(120),
	email: normalizedEmail,
	birthdate,
	universityName: requiredText(160),
	phone: optionalText,
	facebookProfileUrl: optionalText,
	answers: answersSchema.default({}),
});

export const registrationFileSchema = z.object({
	memberIndex: z.number().int().min(0).max(9),
	kind: z.enum(["cv", "proof"]),
	uploadId: z.uuid(),
	filename: z.string().trim().min(1).max(255),
	mimeType: z.string().trim().min(1).max(255),
	fileSize: z.number().int().nonnegative(),
});
export type RegistrationFile = z.infer<typeof registrationFileSchema>;

/** Generic registration payload; validated against the round's admission form by validateRegistration. */
export const registrationInputSchema = z.object({
	round: roundIdSchema,
	teamName: requiredText(100),
	captainFullName: requiredText(120),
	captainBirthdate: birthdate,
	captainPhone: phoneSchema,
	captainUniversityName: requiredText(160),
	captainFacebookProfileUrl: optionalText,
	captainAnswers: answersSchema.default({}),
	awarenessSource: awarenessSource.optional(),
	awarenessSourceDetail: awarenessDetail,
	teammates: z.array(registrationMemberSchema).max(9),
	teamAnswers: answersSchema.default({}),
	preferenceIds: z.array(z.string().trim().min(1).max(128)).max(10).default([]),
	files: z.array(registrationFileSchema).max(110).default([]),
});
export type RegistrationInput = z.infer<typeof registrationInputSchema>;

export type RegistrationRules = {
	form: AdmissionForm;
	teamSizeMin: number;
	teamSizeMax: number;
	collectPreferences: boolean;
	preferenceCount: number;
	activeTrackIds: string[];
};

export type NormalizedRegistrationMember = {
	fullName: string;
	email: string;
	birthdate: string;
	universityName: string;
	phone: string | null;
	facebookProfileUrl: string | null;
	answers: Record<string, string>;
};

function validateCustomAnswers(fields: CustomField[], answers: Record<string, string>, path: string, issues: string[]) {
	const result: Record<string, string> = {};
	for (const field of fields) {
		const value = (answers[field.key] ?? "").trim();
		if (!value) {
			if (field.required) issues.push(`${path}.${field.key}:REQUIRED`);
			continue;
		}
		if (containsEmoji(value) && field.type !== "textarea") issues.push(`${path}.${field.key}:EMOJI_NOT_ALLOWED`);
		if (value.length > (field.type === "textarea" ? 5000 : 500)) issues.push(`${path}.${field.key}:TOO_LONG`);
		if (field.type === "url" && !/^https?:\/\/[^\s]+$/i.test(value)) issues.push(`${path}.${field.key}:INVALID_URL`);
		if (field.type === "select" && !field.options.some((option) => option.value === value)) {
			issues.push(`${path}.${field.key}:INVALID_OPTION`);
		}
		result[field.key] = value;
	}
	return result;
}

function validateContact(requirement: AdmissionForm["memberPhone"], value: string | undefined,
	schema: z.ZodType<string>, path: string, issues: string[]) {
	const trimmed = value?.trim() ?? "";
	if (requirement === "off" || (!trimmed && requirement === "optional")) return null;
	if (!trimmed) {
		issues.push(`${path}:REQUIRED`);
		return null;
	}
	const parsed = schema.safeParse(trimmed);
	if (!parsed.success) {
		issues.push(`${path}:INVALID`);
		return null;
	}
	return parsed.data;
}

/**
 * Applies a round's admission form to a registration payload. Returns the normalized roster
 * (captain first) and issue codes; callers reject the registration when issues is non-empty.
 */
export function validateRegistration(input: RegistrationInput, captainEmail: string, rules: RegistrationRules) {
	const { form } = rules;
	const issues: string[] = [];
	const teamSize = input.teammates.length + 1;
	if (teamSize < rules.teamSizeMin || teamSize > rules.teamSizeMax) issues.push("teammates:TEAM_SIZE");

	const emails = [captainEmail.trim().toLowerCase(), ...input.teammates.map((member) => member.email)];
	if (new Set(emails).size !== emails.length) issues.push("teammates:DUPLICATE_EMAILS");
	if (form.gmailOnly) input.teammates.forEach((member, index) => {
		if (!member.email.endsWith("@gmail.com")) issues.push(`teammates.${index}.email:GMAIL_EMAIL_REQUIRED`);
	});

	let awarenessSourceValue: AwarenessSource | null = null;
	let awarenessDetailValue: string | null = null;
	if (form.awarenessSource) {
		if (!input.awarenessSource) issues.push("awarenessSource:REQUIRED");
		else {
			awarenessSourceValue = input.awarenessSource;
			if (awarenessSourcesRequiringDetail.includes(input.awarenessSource)) {
				if (!input.awarenessSourceDetail) issues.push("awarenessSourceDetail:REQUIRED");
				else awarenessDetailValue = input.awarenessSourceDetail;
			}
		}
	}

	const teamFields = form.customFields.filter((field) => field.scope === "team");
	const memberFields = form.customFields.filter((field) => field.scope === "member");
	const teamAnswers = validateCustomAnswers(teamFields, input.teamAnswers, "teamAnswers", issues);

	const captain: NormalizedRegistrationMember = {
		fullName: input.captainFullName,
		email: emails[0]!,
		birthdate: input.captainBirthdate,
		universityName: input.captainUniversityName,
		phone: form.memberPhone === "off" ? null : input.captainPhone,
		facebookProfileUrl: validateContact(form.memberFacebook, input.captainFacebookProfileUrl,
			facebookProfileUrlSchema, "captainFacebookProfileUrl", issues),
		answers: validateCustomAnswers(memberFields, input.captainAnswers, "captainAnswers", issues),
	};
	const teammates = input.teammates.map((member, index): NormalizedRegistrationMember => ({
		fullName: member.fullName,
		email: member.email,
		birthdate: member.birthdate,
		universityName: member.universityName,
		phone: validateContact(form.memberPhone, member.phone, phoneSchema, `teammates.${index}.phone`, issues),
		facebookProfileUrl: validateContact(form.memberFacebook, member.facebookProfileUrl,
			facebookProfileUrlSchema, `teammates.${index}.facebookProfileUrl`, issues),
		answers: validateCustomAnswers(memberFields, member.answers, `teammates.${index}.answers`, issues),
	}));

	let preferenceIds: string[] = [];
	if (rules.collectPreferences) {
		const active = new Set(rules.activeTrackIds);
		if (input.preferenceIds.length !== rules.preferenceCount
			|| new Set(input.preferenceIds).size !== input.preferenceIds.length) {
			issues.push("preferences:INVALID_PREFERENCES");
		} else if (input.preferenceIds.some((id) => !active.has(id))) {
			issues.push("preferences:INACTIVE_PREFERENCE");
		} else preferenceIds = input.preferenceIds;
	}

	const files = input.files;
	if (files.some((file) => file.memberIndex >= teamSize)) issues.push("files:UNKNOWN_MEMBER");
	if (!form.cv && files.some((file) => file.kind === "cv")) issues.push("files:CV_NOT_ACCEPTED");
	if (!form.proofs.enabled && files.some((file) => file.kind === "proof")) issues.push("files:PROOFS_NOT_ACCEPTED");
	if (new Set(files.map((file) => file.uploadId)).size !== files.length) issues.push("files:DUPLICATE_UPLOADS");
	for (let memberIndex = 0; memberIndex < teamSize; memberIndex += 1) {
		const memberFiles = files.filter((file) => file.memberIndex === memberIndex);
		const cvCount = memberFiles.filter((file) => file.kind === "cv").length;
		if (form.cv && cvCount !== 1) issues.push(`cvs.${memberIndex}:CV_REQUIRED`);
		if (memberFiles.filter((file) => file.kind === "proof").length > form.proofs.maxPerMember) {
			issues.push(`proofs.${memberIndex}:TOO_MANY_PROOFS`);
		}
	}
	if (form.proofs.enabled) {
		const membersWithProofs = new Set(files.filter((file) => file.kind === "proof").map((file) => file.memberIndex)).size;
		if (membersWithProofs < Math.min(form.proofs.minMembers, teamSize)) issues.push("proofs:INSUFFICIENT_CV_PROOFS");
	}

	return {
		issues,
		roster: [captain, ...teammates],
		teamAnswers,
		awarenessSource: awarenessSourceValue,
		awarenessSourceDetail: awarenessDetailValue,
		preferenceIds,
	};
}
