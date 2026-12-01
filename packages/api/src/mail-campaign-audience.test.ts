import assert from "node:assert/strict";
import test from "node:test";

import {
	mailCampaignAudienceSchema,
	matchesPreferenceSelection,
	unknownMailCampaignTrackIds,
} from "./mail-campaign-audience";
import type { MailCampaignAudience } from "./mail-campaign-schema";

const product = "round-1-product-growth";
const societal = "round-1-societal-pr-marcom";
const marketResearch = "round-1-market-research-trade";

const audience = (overrides: Partial<MailCampaignAudience> = {}): MailCampaignAudience => ({
	round: "1",
	registrationStatuses: ["approved"],
	eliminationFilter: "active",
	submissionFilter: "any",
	preferenceStatuses: ["assigned"],
	assignedTrackIds: [product],
	admissionKinds: ["application"],
	...overrides,
});

test("assigned teams match one or multiple selected tracks", () => {
	assert.equal(matchesPreferenceSelection({ preferenceStatus: "assigned", assignedTrackId: product }, audience(), true), true);
	assert.equal(matchesPreferenceSelection({ preferenceStatus: "assigned", assignedTrackId: societal }, audience(), true), false);
	assert.equal(matchesPreferenceSelection({ preferenceStatus: "assigned", assignedTrackId: societal },
		audience({ assignedTrackIds: [product, societal] }), true), true);
});

test("an empty track selection matches every assigned track", () => {
	for (const assignedTrackId of [product, societal, marketResearch]) {
		assert.equal(matchesPreferenceSelection({ preferenceStatus: "assigned", assignedTrackId },
			audience({ assignedTrackIds: [] }), true), true);
	}
});

test("track selection narrows only the assigned branch of mixed statuses", () => {
	const mixed = audience({ preferenceStatuses: ["submitted", "assigned"] });
	assert.equal(matchesPreferenceSelection({ preferenceStatus: "submitted", assignedTrackId: null }, mixed, true), true);
	assert.equal(matchesPreferenceSelection({ preferenceStatus: "assigned", assignedTrackId: societal }, mixed, true), false);
	assert.equal(matchesPreferenceSelection({ preferenceStatus: "not_submitted", assignedTrackId: null }, mixed, true), false);
});

test("rounds without tracks ignore preference and track filters", () => {
	assert.equal(matchesPreferenceSelection({ preferenceStatus: "not_submitted", assignedTrackId: null }, audience(), false), true);
});

test("duplicate track IDs and admission kinds are rejected", () => {
	assert.equal(mailCampaignAudienceSchema.safeParse(audience()).success, true);
	assert.equal(mailCampaignAudienceSchema.safeParse(audience({ assignedTrackIds: [product, product] })).success, false);
	assert.equal(mailCampaignAudienceSchema.safeParse(audience({ admissionKinds: ["promotion", "promotion"] })).success, false);
	assert.equal(mailCampaignAudienceSchema.safeParse(audience({ admissionKinds: [] })).success, true);
	assert.deepEqual(unknownMailCampaignTrackIds([product, "missing"], [product, societal]), ["missing"]);
});
