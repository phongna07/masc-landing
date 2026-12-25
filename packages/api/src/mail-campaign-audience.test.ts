import assert from "node:assert/strict";
import test from "node:test";

import {
	mailCampaignAudienceSchema,
	unknownMailCampaignTrackIds,
} from "./mail-campaign-audience";
import type { MailCampaignAudience } from "./mail-campaign-schema";

const product = "round-1-product-growth";
const societal = "round-1-societal-pr-marcom";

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

test("duplicate track IDs and admission kinds are rejected", () => {
	assert.equal(mailCampaignAudienceSchema.safeParse(audience()).success, true);
	assert.equal(mailCampaignAudienceSchema.safeParse(audience({ assignedTrackIds: [product, product] })).success, false);
	assert.equal(mailCampaignAudienceSchema.safeParse(audience({ admissionKinds: ["promotion", "promotion"] })).success, false);
	assert.equal(mailCampaignAudienceSchema.safeParse(audience({ admissionKinds: [] })).success, true);
	assert.deepEqual(unknownMailCampaignTrackIds([product, "missing"], [product, societal]), ["missing"]);
});
