import { z } from "zod";

import {
	admissionKinds,
	eliminationFilters,
	preferenceStatuses,
	registrationStatuses,
	submissionFilters,
	type MailCampaignAudience,
	type PreferenceStatus,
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

/**
 * Track filters apply only to rounds that use tracks. An assigned team matches when no specific
 * tracks are selected or its track is among the selected ones.
 */
export function matchesPreferenceSelection(
	team: { preferenceStatus: PreferenceStatus; assignedTrackId: string | null },
	audience: Pick<MailCampaignAudience, "preferenceStatuses" | "assignedTrackIds">,
	roundUsesTracks: boolean,
) {
	if (!roundUsesTracks) return true;
	if (!audience.preferenceStatuses.includes(team.preferenceStatus)) return false;
	return team.preferenceStatus !== "assigned" || audience.assignedTrackIds.length === 0
		|| (team.assignedTrackId !== null && audience.assignedTrackIds.includes(team.assignedTrackId));
}

export function unknownMailCampaignTrackIds(selectedIds: string[], knownIds: string[]) {
	const known = new Set(knownIds);
	return selectedIds.filter((id) => !known.has(id));
}
