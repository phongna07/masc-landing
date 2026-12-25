"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import Link from "next/link";

import { useRoundLabel } from "@/hooks/use-round-label";
import { trpc } from "@/utils/trpc";
import { DashboardSkeleton, StateCard } from "./dashboard-parts";
import { ProblemStatementPreview } from "./problem-statement-preview";
import RoundSubmission from "./round-submission";
import { RoundTrackCard } from "./round-track-card";
import { TeamOverview } from "./team-overview";
import type { PublicRound, Session, UploadLimits } from "./types";

// Most visits are by teams that already registered, so the form loads only when it is shown.
const RegistrationForm = dynamic(() => import("./registration-form").then((module) => module.RegistrationForm), {
  loading: () => <DashboardSkeleton />,
});

export function RoundDashboard({ round, session, uploadLimits }: {
  round: PublicRound;
  session: Session;
  uploadLimits: UploadLimits;
}) {
  const t = useTranslations("Dashboard");
  const roundLabel = useRoundLabel();
  const membership = useQuery(trpc.registration.current.queryOptions({ round: round.id }));
  if (membership.isPending) return <DashboardSkeleton />;
  if (membership.isLoadingError) return <StateCard title={t("errors.loadTitle")} description={t("errors.loadDescription")} retry={() => membership.refetch()} />;
  const back = <Link className="admin-back-link" href="/dashboard">← {t("hub.back")}</Link>;
  if (!membership.data.registered) {
    return <div className="team-dashboard">{back}
      {round.registrationPath
        ? round.admissionOpen ? <RegistrationForm session={session} round={round} path={round.registrationPath}
          maxCvFileSize={uploadLimits.participantCv} />
          : <Card className="dashboard-state-card"><CardHeader><CardTitle>{t("hub.closed")}</CardTitle></CardHeader><CardContent><p>{t("hub.closedDescription")}</p></CardContent></Card>
        : <Card className="dashboard-state-card"><CardHeader><CardTitle>{t("hub.notEligible")}</CardTitle></CardHeader><CardContent><p>{t("hub.eligibilityDescription", { roundLabel: roundLabel(round.id) })}</p></CardContent></Card>}
    </div>;
  }
  const team = membership.data.team;
  const isApproved = team.status === "approved";
  const hasTrackCard = round.trackMode !== "none";
  const submittableDeliverables = round.deliverables.filter((deliverable) => !deliverable.requiresTrack || team.assignedTrack);
  let section = 1;
  return <div className="team-dashboard">{back}
    <TeamOverview membership={membership.data} round={round} />
    {hasTrackCard && <RoundTrackCard membership={membership.data} round={round} sectionNumber={String(section += 1).padStart(2, "0")} />}
    {isApproved && <RoundDocument round={round} />}
    {isApproved && submittableDeliverables.map((deliverable) => <RoundSubmission key={deliverable.id} round={round.id}
      deliverable={deliverable} showDeliverableName={round.deliverables.length > 1}
      sectionNumber={String(section += 1).padStart(2, "0")} />)}
  </div>;
}

function RoundDocument({ round }: { round: PublicRound }) {
  const t = useTranslations("Dashboard");
  const roundLabel = useRoundLabel()(round.id);
  const documents = useQuery({ ...trpc.roundProblemStatement.current.queryOptions({ round: round.id }), enabled: round.problemStatementPublished });
  if (!round.problemStatementPublished || !documents.data?.roundDocument) return null;
  return <Card className="dashboard-card">
    <CardHeader><CardTitle>{t("problemStatement.title", { roundLabel })}</CardTitle></CardHeader>
    <CardContent><ProblemStatementPreview statement={documents.data.roundDocument} /></CardContent>
  </Card>;
}
