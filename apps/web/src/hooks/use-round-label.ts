"use client";

import { localize, type RoundId } from "@masc-landing/api/rounds";
import { useLocale, useTranslations } from "next-intl";

import { useRoundSummaries } from "@/components/rounds-provider";

/** Returns a function resolving a round id to its localized name. */
export function useRoundLabel() {
	const t = useTranslations("RoundLabels");
	const locale = useLocale();
	const rounds = useRoundSummaries();

	return (round: RoundId | number) => {
		const summary = rounds.find((candidate) => candidate.id === String(round));
		return summary ? localize(summary.name, locale) : t("numbered", { round });
	};
}

export function useRoundBySlug(slug: string) {
	return useRoundSummaries().find((round) => round.slug === slug) ?? null;
}
