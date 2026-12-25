import assert from "node:assert/strict";
import { test } from "node:test";

import { roundPhase, seasonRounds, seasonStatus } from "./season.ts";

const at = (value) => Date.parse(value);

test("applications close at the end of 10 August in Vietnam", () => {
	assert.equal(seasonStatus(at("2026-08-10T23:59:00+07:00")).applicationsClosed, false);
	assert.equal(seasonStatus(at("2026-08-11T00:00:00+07:00")).applicationsClosed, true);
});

test("the season ends after the finale", () => {
	assert.equal(seasonStatus(at("2026-11-07T23:59:00+07:00")).ended, false);
	assert.equal(seasonStatus(at("2026-11-08T00:00:00+07:00")).ended, true);
});

test("rounds are past, current or upcoming", () => {
	assert.deepEqual(seasonRounds.map((round) => roundPhase(round, at("2026-10-05T12:00:00+07:00"))), ["past", "past", "current", "upcoming", "upcoming"]);
});
