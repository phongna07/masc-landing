import assert from "node:assert/strict";
import test from "node:test";

import { resolveSubmissionAvailability } from "./submission-availability-policy";

const open = { roundOpen: true, deliverableOpen: true, requiresTrack: false };

test("a closed round master switch denies every deliverable and track", () => {
	for (const requiresTrack of [false, true]) {
		for (const trackOpen of [false, true]) {
			assert.deepEqual(resolveSubmissionAvailability({ ...open, roundOpen: false, requiresTrack, trackAssigned: true, trackOpen }),
				{ isOpen: false, reason: "ROUND_SUBMISSION_CLOSED" });
		}
	}
});

test("a closed deliverable is denied even when the round is open", () => {
	assert.deepEqual(resolveSubmissionAvailability({ ...open, deliverableOpen: false }),
		{ isOpen: false, reason: "DELIVERABLE_CLOSED" });
});

test("deliverables without a track requirement ignore track state", () => {
	assert.deepEqual(resolveSubmissionAvailability({ ...open, trackAssigned: false, trackOpen: false }),
		{ isOpen: true, reason: null });
});

test("track-bound deliverables need an assigned and open track", () => {
	const trackBound = { ...open, requiresTrack: true };
	assert.deepEqual(resolveSubmissionAvailability({ ...trackBound, trackAssigned: false, trackOpen: true }),
		{ isOpen: false, reason: "TRACK_NOT_ASSIGNED" });
	assert.deepEqual(resolveSubmissionAvailability({ ...trackBound, trackAssigned: true, trackOpen: false }),
		{ isOpen: false, reason: "TRACK_SUBMISSION_CLOSED" });
	assert.deepEqual(resolveSubmissionAvailability({ ...trackBound, trackAssigned: true, trackOpen: true }),
		{ isOpen: true, reason: null });
});
