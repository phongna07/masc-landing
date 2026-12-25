"use client";

import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import Link from "next/link";
import type { Route } from "next";
import { useTranslations } from "next-intl";

import { useRoundSummaries } from "@/components/rounds-provider";
import { useRoundLabel } from "@/hooks/use-round-label";
import { AdminEmpty, AdminHeading } from "../admin-state";

export default function AdminTeamsPage() {
  const t = useTranslations("Admin");
  const roundLabel = useRoundLabel();
  const rounds = useRoundSummaries().filter((round) => !round.archivedAt);
  return <><AdminHeading eyebrow={t("eyebrow")} title={t("teams.title")} description={t("teams.roundHubDescription")} />
    {rounds.length === 0 ? <AdminEmpty title={t("rounds.emptyTitle")} description={t("rounds.emptyDescription")} />
      : <div className="admin-round-settings">{rounds.map((round) => <Card className="admin-round-setting" key={round.id}>
        <CardHeader><CardTitle>{t("teams.roundTitle", { roundLabel: roundLabel(round.id) })}</CardTitle><p>{t("teams.roundDescription", { roundLabel: roundLabel(round.id) })}</p></CardHeader>
        <CardContent><Button nativeButton={false} render={<Link href={`/admin/teams/${round.slug}` as Route} />}>
          {t("teams.openRound", { roundLabel: roundLabel(round.id) })}</Button></CardContent>
      </Card>)}</div>}
  </>;
}
