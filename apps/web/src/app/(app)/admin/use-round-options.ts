"use client";

import type { AppRouter } from "@masc-landing/api/routers/index";
import { useQuery } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";

import { trpc } from "@/utils/trpc";

export type AdminRoundOption = inferRouterOutputs<AppRouter>["admin"]["listRoundOptions"][number];
export type AdminRound = inferRouterOutputs<AppRouter>["admin"]["listRounds"][number];

/** Configured rounds with their tracks, deliverables and promotion graph. */
export function useAdminRoundOptions() {
	return useQuery({ ...trpc.admin.listRoundOptions.queryOptions(), staleTime: 30_000 });
}

/** Rounds that accept promotions from the given source round. */
export function promotionTargets(rounds: AdminRoundOption[] | undefined, sourceRound: string) {
	return (rounds ?? []).filter((round) => round.promotionSources.includes(sourceRound));
}
