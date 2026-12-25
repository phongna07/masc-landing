import { listRoundSummaries } from "@masc-landing/api/round-store";
import { notFound } from "next/navigation";

import AuthenticatedDashboard from "../authenticated-dashboard";

export default async function DashboardTabPage({ params }: { params: Promise<{ tab: string }> }) {
  const { tab } = await params;

  const round = (await listRoundSummaries()).find((candidate) => candidate.slug === tab && !candidate.archivedAt);
  if (!round) {
    notFound();
  }

  return <AuthenticatedDashboard activeRound={round.id} />;
}
