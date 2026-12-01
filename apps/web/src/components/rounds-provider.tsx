"use client";

import type { LocalizedText } from "@masc-landing/api/rounds";
import { createContext, useContext } from "react";

export type RoundLabelSource = { id: string; slug: string; name: LocalizedText; archivedAt: Date | string | null };

const RoundsContext = createContext<RoundLabelSource[]>([]);

/** Makes every round's id, slug and localized name available to client components. */
export function RoundsProvider({ rounds, children }: { rounds: RoundLabelSource[]; children: React.ReactNode }) {
	return <RoundsContext.Provider value={rounds}>{children}</RoundsContext.Provider>;
}

export function useRoundSummaries() {
	return useContext(RoundsContext);
}
