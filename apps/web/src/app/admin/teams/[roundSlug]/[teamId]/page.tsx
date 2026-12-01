import { listRoundSummaries } from "@masc-landing/api/round-store";
import { notFound } from "next/navigation";

import RoundTeamDetail from "../../round-team-detail";

export default async function Page({ params }: { params: Promise<{ roundSlug: string; teamId: string }> }) {
  const { roundSlug, teamId } = await params;
  const round = (await listRoundSummaries()).find((candidate) => candidate.slug === roundSlug);
  if (!round) notFound();
  return <RoundTeamDetail round={round.id} slug={round.slug} teamId={teamId} />;
}
