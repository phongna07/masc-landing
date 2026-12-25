import { listRoundSummaries } from "@masc-landing/api/round-store";
import { notFound } from "next/navigation";

import RoundSubmissionDetail from "./round-submission-detail";

export default async function Page({ params }: { params: Promise<{ roundSlug: string; submissionId: string }> }) {
  const { roundSlug, submissionId } = await params;
  const round = (await listRoundSummaries()).find((candidate) => candidate.slug === roundSlug);
  if (!round) notFound();
  return <RoundSubmissionDetail round={round.id} slug={round.slug} submissionId={submissionId} />;
}
