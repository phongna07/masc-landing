import assert from "node:assert/strict";
import test from "node:test";

import { getEligibleBirthdateRange } from "./registration";
import {
	countRoundOneCvProofMembers,
	MIN_ROUND_ONE_CV_PROOF_MEMBERS,
} from "./round-one-cv-proof-files";
import {
	facebookProfileUrlSchema,
	normalizeFacebookProfileUrl,
	registrationInputSchema,
	type RegistrationInput,
	validateRegistration,
} from "./registration-schema";
import { admissionFormSchema, type AdmissionForm } from "./rounds";

test("requires proof files for at least two distinct Round 1 members", () => {
	const cases = [
		{ proofs: [[], [], []], valid: false },
		{ proofs: [["proof-a"], [], []], valid: false },
		{ proofs: [["proof-a", "proof-b"], [], []], valid: false },
		{ proofs: [["proof-a"], ["proof-b"], []], valid: true },
		{ proofs: [["proof-a"], ["proof-b"], ["proof-c"]], valid: true },
	] as const;

	for (const { proofs, valid } of cases) {
		assert.equal(countRoundOneCvProofMembers(proofs) >= MIN_ROUND_ONE_CV_PROOF_MEMBERS, valid);
	}
});

test("normalizes supported Facebook and Meta profile links to HTTPS", () => {
	const cases = [
		["facebook.com/masc.vn", "https://facebook.com/masc.vn"],
		["http://m.facebook.com/profile.php?id=123", "https://m.facebook.com/profile.php?id=123"],
		["https://web.facebook.com/masc.vn", "https://web.facebook.com/masc.vn"],
		["fb.com/masc.vn", "https://fb.com/masc.vn"],
		["fb.me/masc.vn", "https://fb.me/masc.vn"],
		["m.me/masc.vn", "https://m.me/masc.vn"],
		["messenger.com/t/masc.vn", "https://messenger.com/t/masc.vn"],
	] as const;

	for (const [input, expected] of cases) {
		assert.equal(normalizeFacebookProfileUrl(input), expected);
		assert.equal(facebookProfileUrlSchema.parse(input), expected);
	}
});

test("rejects invalid, unsafe, root-only, and lookalike Facebook links", () => {
	const invalid = [
		"facebook.com",
		"https://fb.me/",
		"https://facebook.com.evil.example/profile",
		"https://notfacebook.com/profile",
		"ftp://facebook.com/profile",
		"https://user:password@facebook.com/profile",
		"not a url",
		`facebook.com/${"a".repeat(2048)}`,
	];

	for (const input of invalid) {
		assert.equal(normalizeFacebookProfileUrl(input), null);
		assert.equal(facebookProfileUrlSchema.safeParse(input).success, false);
	}
});

function baseRegistrationInput(overrides: Record<string, unknown> = {}): RegistrationInput {
	const birthdate = getEligibleBirthdateRange().min;
	return registrationInputSchema.parse({
		round: "0.5",
		teamName: "Team Hypernova",
		captainFullName: "Captain One",
		captainBirthdate: birthdate,
		captainPhone: "+84 912 345 678",
		captainUniversityName: "MASC University",
		awarenessSource: "masc_fanpage",
		teammates: [
			{ fullName: "Member Two", email: "member.two@gmail.com", birthdate, universityName: "MASC University" },
			{ fullName: "Member Three", email: "member.three@gmail.com", birthdate, universityName: "MASC University" },
		],
		...overrides,
	});
}

const openRegistration = admissionFormSchema.parse({ awarenessSource: true });
const application: AdmissionForm = admissionFormSchema.parse({
	memberPhone: "required",
	memberFacebook: "required",
	cv: true,
	proofs: { enabled: true, maxPerMember: 10, minMembers: 2 },
	awarenessSource: true,
	preferences: true,
});
const rules = (form: AdmissionForm, overrides = {}) => ({
	form, teamSizeMin: 3, teamSizeMax: 3, collectPreferences: form.preferences, preferenceCount: 3,
	activeTrackIds: ["a", "b", "c", "d"], ...overrides,
});
const file = (memberIndex: number, kind: "cv" | "proof") => ({
	memberIndex, kind, uploadId: crypto.randomUUID(), filename: `${kind}.pdf`, mimeType: "application/pdf", fileSize: 42,
});

test("an open registration accepts the basic roster and records the captain first", () => {
	const result = validateRegistration(baseRegistrationInput(), "Captain@Example.com", rules(openRegistration));
	assert.deepEqual(result.issues, []);
	assert.deepEqual(result.roster.map((member) => member.email), ["captain@example.com", "member.two@gmail.com", "member.three@gmail.com"]);
	assert.equal(result.roster[0]!.phone, null);
	assert.equal(result.awarenessSource, "masc_fanpage");
});

test("team size, duplicate emails, and Gmail-only rules come from the round configuration", () => {
	const input = baseRegistrationInput();
	assert.ok(validateRegistration(input, "captain@example.com", rules(openRegistration, { teamSizeMin: 4, teamSizeMax: 4 }))
		.issues.includes("teammates:TEAM_SIZE"));
	assert.ok(validateRegistration(input, "member.two@gmail.com", rules(openRegistration)).issues.includes("teammates:DUPLICATE_EMAILS"));
	const outlook = baseRegistrationInput({ teammates: input.teammates.map((member, index) => index === 0 ? { ...member, email: "two@outlook.com" } : member) });
	assert.ok(validateRegistration(outlook, "captain@example.com", rules(openRegistration)).issues.includes("teammates.0.email:GMAIL_EMAIL_REQUIRED"));
	assert.deepEqual(validateRegistration(outlook, "captain@example.com",
		rules(admissionFormSchema.parse({ awarenessSource: true, gmailOnly: false }))).issues, []);
});

test("applications require contacts, CVs, proof coverage, and valid preferences", () => {
	const base = baseRegistrationInput();
	const complete = baseRegistrationInput({
		captainFacebookProfileUrl: "facebook.com/captain.one",
		teammates: base.teammates.map((member, index) => ({
			...member, phone: index === 0 ? "0912345678" : "0987654321", facebookProfileUrl: `facebook.com/member.${index + 2}`,
		})),
		preferenceIds: ["a", "b", "c"],
		files: [file(0, "cv"), file(1, "cv"), file(2, "cv"), file(0, "proof"), file(1, "proof")],
	});
	const result = validateRegistration(complete, "captain@example.com", rules(application));
	assert.deepEqual(result.issues, []);
	assert.equal(result.roster[0]!.phone, "+84 912 345 678");
	assert.equal(result.roster[0]!.facebookProfileUrl, "https://facebook.com/captain.one");
	assert.equal(result.roster[1]!.facebookProfileUrl, "https://facebook.com/member.2");

	const issues = (overrides: Record<string, unknown>) =>
		validateRegistration({ ...complete, ...overrides } as RegistrationInput, "captain@example.com", rules(application)).issues;
	assert.ok(issues({ captainFacebookProfileUrl: undefined }).includes("captainFacebookProfileUrl:REQUIRED"));
	assert.ok(issues({ teammates: complete.teammates.map((member, index) => index === 0 ? { ...member, phone: "" } : member) })
		.includes("teammates.0.phone:REQUIRED"));
	assert.ok(issues({ teammates: complete.teammates.map((member, index) => index === 1 ? { ...member, facebookProfileUrl: "example.com/member" } : member) })
		.includes("teammates.1.facebookProfileUrl:INVALID"));
	assert.ok(issues({ files: complete.files.filter((item) => !(item.kind === "cv" && item.memberIndex === 2)) }).includes("cvs.2:CV_REQUIRED"));
	assert.ok(issues({ files: complete.files.filter((item) => !(item.kind === "proof" && item.memberIndex === 1)) })
		.includes("proofs:INSUFFICIENT_CV_PROOFS"));
	assert.ok(issues({ preferenceIds: ["a", "a", "b"] }).includes("preferences:INVALID_PREFERENCES"));
	assert.ok(issues({ preferenceIds: ["a", "b", "z"] }).includes("preferences:INACTIVE_PREFERENCE"));
});

test("open registrations reject files the form does not collect", () => {
	const input = baseRegistrationInput({ files: [file(0, "cv")] });
	assert.ok(validateRegistration(input, "captain@example.com", rules(openRegistration)).issues.includes("files:CV_NOT_ACCEPTED"));
});

test("custom fields validate required values, URLs, and select options", () => {
	const form = admissionFormSchema.parse({
		awarenessSource: false,
		customFields: [
			{ key: "portfolio", label: { en: "Portfolio", vi: "Portfolio" }, type: "url", scope: "team", required: true },
			{ key: "size", label: { en: "Shirt", vi: "Áo" }, type: "select", scope: "member", required: false,
				options: [{ value: "m", label: { en: "M", vi: "M" } }, { value: "l", label: { en: "L", vi: "L" } }] },
		],
	});
	const valid = baseRegistrationInput({ teamAnswers: { portfolio: "https://example.com" }, captainAnswers: { size: "m" } });
	const result = validateRegistration(valid, "captain@example.com", rules(form));
	assert.deepEqual(result.issues, []);
	assert.deepEqual(result.teamAnswers, { portfolio: "https://example.com" });
	assert.deepEqual(result.roster[0]!.answers, { size: "m" });
	const invalid = baseRegistrationInput({ teamAnswers: { portfolio: "not a url" }, captainAnswers: { size: "xl" } });
	assert.deepEqual(validateRegistration(invalid, "captain@example.com", rules(form)).issues,
		["teamAnswers.portfolio:INVALID_URL", "captainAnswers.size:INVALID_OPTION"]);
	assert.ok(validateRegistration(baseRegistrationInput(), "captain@example.com", rules(form)).issues
		.includes("teamAnswers.portfolio:REQUIRED"));
});
