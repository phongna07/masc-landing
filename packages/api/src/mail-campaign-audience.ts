import { z } from "zod";

import {
	admissionKinds,
	eliminationFilters,
	preferenceStatuses,
	registrationStatuses,
	submissionFilters,
} from "./mail-campaign-schema";
import { roundIdSchema } from "./rounds";

export const mailCampaignAudienceSchema = z.object({
	round: roundIdSchema,
	registrationStatuses: z.array(z.enum(registrationStatuses)).min(1).max(registrationStatuses.length),
	eliminationFilter: z.enum(eliminationFilters),
	submissionFilter: z.enum(submissionFilters),
	preferenceStatuses: z.array(z.enum(preferenceStatuses)).min(1).max(preferenceStatuses.length),
	assignedTrackIds: z.array(z.string().trim().min(1).max(128)).max(500)
		.refine((ids) => new Set(ids).size === ids.length, "DUPLICATE_ASSIGNED_TRACK_IDS"),
	admissionKinds: z.array(z.enum(admissionKinds)).max(admissionKinds.length)
		.refine((kinds) => new Set(kinds).size === kinds.length, "DUPLICATE_ADMISSION_KINDS"),
});

export function unknownMailCampaignTrackIds(selectedIds: string[], knownIds: string[]) {
	const known = new Set(knownIds);
	return selectedIds.filter((id) => !known.has(id));
}
