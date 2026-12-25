/** The published dates of the 2026 season, in Vietnam time. Keep them in step with Home.journey in the translations. */
export const seasonRounds = [
	{ key: "round05", marker: "00", startsAt: "2026-07-20T00:00:00+07:00", endsAt: "2026-08-11T00:00:00+07:00" },
	{ key: "round1", marker: "01", startsAt: "2026-09-01T00:00:00+07:00", endsAt: "2026-09-21T00:00:00+07:00" },
	{ key: "round2", marker: "02", startsAt: "2026-10-03T00:00:00+07:00", endsAt: "2026-10-12T00:00:00+07:00" },
	{ key: "round3", marker: "03", startsAt: "2026-10-17T00:00:00+07:00", endsAt: "2026-11-04T00:00:00+07:00" },
	{ key: "round4", marker: "04", startsAt: "2026-11-07T00:00:00+07:00", endsAt: "2026-11-08T00:00:00+07:00" },
] as const;

export type RoundPhase = "past" | "current" | "upcoming";

export function roundPhase(round: { startsAt: string; endsAt: string }, now: number): RoundPhase {
	if (now >= Date.parse(round.endsAt)) return "past";
	return now >= Date.parse(round.startsAt) ? "current" : "upcoming";
}

/** Whether new teams can still apply, whether the finale is over, and so what the public pages should offer. */
export function seasonStatus(now: number) {
	return {
		applicationsClosed: now >= Date.parse(seasonRounds[0].endsAt),
		ended: now >= Date.parse(seasonRounds[seasonRounds.length - 1]!.endsAt),
	};
}
