export type SubmissionClosedReason =
	| "ROUND_SUBMISSION_CLOSED"
	| "DELIVERABLE_CLOSED"
	| "TRACK_NOT_ASSIGNED"
	| "TRACK_SUBMISSION_CLOSED";

export type SubmissionAvailability =
	| { isOpen: true; reason: null }
	| { isOpen: false; reason: SubmissionClosedReason };

/**
 * A deliverable accepts uploads only when the round master switch and the deliverable are open,
 * and, for track-bound deliverables, the team has an assigned track that is also open.
 */
export function resolveSubmissionAvailability(input: {
	roundOpen: boolean;
	deliverableOpen: boolean;
	requiresTrack: boolean;
	trackAssigned?: boolean;
	trackOpen?: boolean;
}): SubmissionAvailability {
	if (!input.roundOpen) return { isOpen: false, reason: "ROUND_SUBMISSION_CLOSED" };
	if (!input.deliverableOpen) return { isOpen: false, reason: "DELIVERABLE_CLOSED" };
	if (!input.requiresTrack) return { isOpen: true, reason: null };
	if (!input.trackAssigned) return { isOpen: false, reason: "TRACK_NOT_ASSIGNED" };
	if (!input.trackOpen) return { isOpen: false, reason: "TRACK_SUBMISSION_CLOSED" };
	return { isOpen: true, reason: null };
}
