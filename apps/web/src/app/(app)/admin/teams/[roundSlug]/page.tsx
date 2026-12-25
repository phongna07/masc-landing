import { listRoundSummaries } from "@masc-landing/api/round-store";
import { notFound } from "next/navigation";

import RoundTeamList from "../round-team-list";

export default async function Page({ params }: { params: Promise<{ roundSlug: string }> }) {
  const { roundSlug } = await params;
  const round = (await listRoundSummaries()).find((candidate) => candidate.slug === roundSlug);
  if (!round) notFound();
  return <RoundTeamList round={round.id} slug={round.slug} />;
}
