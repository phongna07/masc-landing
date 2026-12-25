"use client";

import { shouldShowProblemStatementReminder } from "@masc-landing/api/round-problem-statements";
import { localize } from "@masc-landing/api/rounds";
import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  CircleXIcon,
  FileTextIcon,
  ListChecksIcon,
  MessageSquareQuoteIcon,
} from "lucide-react";
import type { Route } from "next";
import { useLocale, useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import Link from "next/link";

import { useRoundLabel } from "@/hooks/use-round-label";
import AnnouncementsSkeleton from "./announcements-skeleton";
import type { Memberships, PublicRound, SubmissionStatuses } from "./types";

const AnnouncementsFeed = dynamic(() => import("./announcements-feed"), {
  loading: () => <AnnouncementsSkeleton />,
});

export function RoundHub({ rounds, memberships, submissionStatuses }: {
  rounds: PublicRound[];
  memberships: Memberships;
  submissionStatuses: SubmissionStatuses;
}) {
  const t = useTranslations("Dashboard");
  const locale = useLocale();
  const roundLabel = useRoundLabel();
  const visibleRounds = rounds.filter((round) => round.dashboardVisible);

  return <div className="round-hub">
    {visibleRounds.length === 0 ? <Card className="dashboard-state-card"><CardHeader><CardTitle>{t("hub.emptyTitle")}</CardTitle></CardHeader>
      <CardContent><p>{t("hub.emptyDescription")}</p></CardContent></Card>
      : <div className="round-entry-grid">{visibleRounds.map((round) => {
        const membership = memberships[round.id];
        const submissionStatus = submissionStatuses[round.id] ?? null;
        const hasRegistration = round.registrationPath !== null;
        const canApply = !membership && hasRegistration && round.admissionOpen;
        const joinedSourceRound = round.promotionSourceRoundIds.find((sourceId) => memberships[sourceId]);
        const description = canApply && round.registrationPath?.kind === "application" && joinedSourceRound
          ? t("hub.applicationAlternative", { roundLabel: roundLabel(joinedSourceRound) })
          : round.description ? localize(round.description, locale) : null;
        const state = round.isEnded ? "ended" : membership ? membership.team.status : canApply ? "open"
          : hasRegistration ? "closed" : "locked";
        const isSubmissionOngoing = membership?.team.status === "approved" && round.submissionOpen
          && round.deliverables.some((deliverable) => deliverable.isOpen && (!deliverable.requiresTrack
            || membership.team.assignedTrack?.isSubmissionOpen === true));
        const needsPreferences = round.trackMode === "ranked_preferences" && membership
          && membership.team.preferenceStatus === "not_submitted" && membership.team.status === "approved";
        const stateLabel = round.isEnded ? t("hub.ended") : isSubmissionOngoing ? t("hub.ongoing")
          : membership ? t(`status.${membership.team.status}`) : canApply ? t("hub.open")
            : hasRegistration ? t("hub.closed") : t("hub.notEligible");
        const href = `/dashboard/${round.slug}` as Route;
        return <Card className={`dashboard-card round-entry-card round-entry-card-${state}`} key={round.id}>
          {membership?.team.isEliminated && <div
            className="round-entry-submission-status round-entry-submission-status-eliminated">
            <CircleXIcon aria-hidden="true" />
            <p>{round.eliminationMessage ? localize(round.eliminationMessage, locale) : t("hub.eliminationDefault")}</p>
          </div>}
          {needsPreferences && <div className="round-entry-submission-status round-entry-submission-status-feedback">
            <ListChecksIcon aria-hidden="true" />
            <p>{t("hub.preferenceReminder", { roundLabel: roundLabel(round.id) })}</p>
          </div>}
          {shouldShowProblemStatementReminder({
            round: round.id,
            membership: membership ?? { registered: false, round: round.id },
            isPublished: round.problemStatementPublished,
            isSubmissionOpen: round.submissionOpen,
            deliverables: round.deliverables,
          }) && <div className="round-entry-submission-status round-entry-submission-status-feedback">
            <FileTextIcon aria-hidden="true" />
            <p>{t("hub.problemStatementPublished", { roundLabel: roundLabel(round.id) })}</p>
          </div>}
          {membership && submissionStatus && <div
            className={`round-entry-submission-status round-entry-submission-status-${submissionStatus}`}>
            {submissionStatus === "feedback" ? <MessageSquareQuoteIcon aria-hidden="true" />
              : <CheckCircle2Icon aria-hidden="true" />}
            <p>{t(`hub.submissionStatus.${submissionStatus}`)}</p>
          </div>}
          <CardHeader>
            <div className="round-entry-topline"><p className="dashboard-card-index">{round.tagline ? localize(round.tagline, locale) : ""}</p>
              <span className={`status-badge status-${state}`}>{stateLabel}</span></div>
            <CardTitle className="uppercase">{t("tabs.round", { roundLabel: roundLabel(round.id) })}</CardTitle>
            {!membership && description && <p>{description}</p>}
          </CardHeader>
          <CardContent>
            {membership ? <div className="round-entry-registration">
              <div className="round-entry-team">
                <span>{t("hub.registeredTeam")}</span><strong>{membership.team.name}</strong>
              </div>
              <Button nativeButton={false} render={<Link href={href} />}>
                {t("hub.go", { roundLabel: roundLabel(round.id) })}<ArrowRightIcon aria-hidden="true" /></Button>
            </div> : <>
              {!canApply && <p className="round-entry-unavailable">
                {hasRegistration ? t("hub.closedDescription") : t("hub.eligibilityDescription", { roundLabel: roundLabel(round.id) })}</p>}
              {canApply && <Button nativeButton={false} render={<Link href={href} />}>
                {t("hub.apply", { roundLabel: roundLabel(round.id) })}<ArrowRightIcon aria-hidden="true" /></Button>}
            </>}
          </CardContent>
        </Card>;
      })}</div>}
    <section id="dashboard-announcements" className="announcement-section" aria-labelledby="dashboard-announcements-title">
      <div className="announcement-section-heading">
        <div><p className="dashboard-card-index">{t("tabs.announcements")}</p>
          <h2 id="dashboard-announcements-title">{t("hub.announcementsTitle")}</h2>
          <p>{t("hub.announcementsDescription")}</p></div>
      </div>
      <AnnouncementsFeed />
    </section>
  </div>;
}
