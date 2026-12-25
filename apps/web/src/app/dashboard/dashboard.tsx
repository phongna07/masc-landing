"use client";

import { env } from "@masc-landing/env/web";
import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownIcon, ArrowRightIcon, MegaphoneIcon, RefreshCwIcon, TicketIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";

import { BrandLogo } from "@/components/hero-brand-logo";
import LanguageSwitcher from "@/components/language-switcher";
import UserMenu from "@/components/user-menu";
import { useRoundLabel } from "@/hooks/use-round-label";
import { trpc } from "@/utils/trpc";
import { DashboardSkeleton, StateCard } from "./dashboard-parts";
import PromotionAnnouncements from "./promotion-announcements";
import { RoundDashboard } from "./round-dashboard";
import { RoundHub } from "./round-hub";
import type { Memberships, PublicRound, Session, SubmissionStatuses, UploadLimits, UserAnnouncements } from "./types";

export default function Dashboard({ session, activeRound, initialRounds, initialMemberships, initialSubmissionStatuses,
  initialUploadLimits, initialUserAnnouncements }: {
    session: Session;
    activeRound: string | null;
    initialRounds: PublicRound[];
    initialMemberships: Memberships;
    initialSubmissionStatuses: SubmissionStatuses;
    initialUploadLimits: UploadLimits;
    initialUserAnnouncements: UserAnnouncements;
  }) {
  const t = useTranslations("Dashboard");
  const roundLabel = useRoundLabel();
  const rounds = useQuery({ ...trpc.registration.rounds.queryOptions(), initialData: initialRounds });
  const memberships = useQuery({ ...trpc.registration.memberships.queryOptions(), initialData: initialMemberships });
  const submissionStatuses = useQuery({
    ...trpc.roundSubmission.statuses.queryOptions(),
    initialData: initialSubmissionStatuses,
  });
  const uploadLimits = useQuery({ ...trpc.uploadLimits.queryOptions(), initialData: initialUploadLimits });
  const round = activeRound ? rounds.data?.find((candidate) => candidate.id === activeRound) ?? null : null;

  return (
    <div className="dashboard-page">
      <header className="dashboard-navbar">
        <Link className="brand" href="/" aria-label={t("nav.homeLabel")}>
          <BrandLogo className="brand-logo" />
          <span className="brand-copy">
            Marketing All-Star Challenge 2026
            <br />
            <small>HYPERNOVA</small>
          </span>
        </Link>
        <div className="dashboard-nav-actions">
          {env.NEXT_PUBLIC_IS_SELLING_TICKETS_OPENED && <Link className="dashboard-ticket-nav" href="/my-tickets">
            <TicketIcon aria-hidden="true" />{t("actions.myTickets")}
          </Link>}
          <LanguageSwitcher />
          <UserMenu />
        </div>
      </header>

      <main className="dashboard-main">
        <div className="dashboard-heading-row">
          <div className="dashboard-heading">
            <p className="dashboard-eyebrow">{t("eyebrow")}</p>
            <h1>{activeRound ? t("hub.roundTitle", { roundLabel: roundLabel(activeRound) }) : t("title")}</h1>
            <p>{t("welcome", { name: session.user.name })}</p>
          </div>
          {!activeRound && <Button className="dashboard-announcement-jump" variant="outline"
            nativeButton={false} render={<a href="#dashboard-announcements" />}>
            <MegaphoneIcon aria-hidden="true" />
            {t("actions.announcement")}
            <ArrowDownIcon aria-hidden="true" />
          </Button>}
        </div>

        {env.NEXT_PUBLIC_IS_SELLING_TICKETS_OPENED && !activeRound && <section className="dashboard-ticket-promo" aria-labelledby="dashboard-ticket-promo-title">
          <div className="dashboard-ticket-promo-copy">
            <p className="dashboard-eyebrow"><TicketIcon aria-hidden="true" />{t("ticketSale.eyebrow")}</p>
            <h2 id="dashboard-ticket-promo-title">{t("ticketSale.title")}</h2>
            <p>{t("ticketSale.description")}</p>
          </div>
          <div className="dashboard-ticket-promo-actions">
            <Button className="dashboard-ticket-buy" size="lg" nativeButton={false} render={<Link href="/tickets" />}>
              {t("ticketSale.buy")}<ArrowRightIcon aria-hidden="true" />
            </Button>
            <Link className="dashboard-ticket-secondary" href="/my-tickets">{t("actions.myTickets")}</Link>
          </div>
        </section>}

        {!activeRound && <PromotionAnnouncements initialAnnouncements={initialUserAnnouncements} />}

        {rounds.isPending || memberships.isPending || uploadLimits.isPending ? (
          <DashboardSkeleton />
        ) : rounds.isError || memberships.isError || uploadLimits.isError ? (
          <Card className="dashboard-state-card">
            <CardHeader>
              <CardTitle>{t("errors.loadTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              <p>{t("errors.loadDescription")}</p>
              <Button onClick={() => { rounds.refetch(); memberships.refetch(); uploadLimits.refetch(); }}>
                <RefreshCwIcon aria-hidden="true" /> {t("actions.retry")}
              </Button>
            </CardContent>
          </Card>
        ) : !activeRound ? <RoundHub rounds={rounds.data} memberships={memberships.data}
          submissionStatuses={submissionStatuses.data ?? initialSubmissionStatuses} />
          : round ? <RoundDashboard round={round} session={session} uploadLimits={uploadLimits.data} />
            : <StateCard title={t("hub.notEligible")} description={t("errors.loadDescription")} retry={() => rounds.refetch()} />}
      </main>
    </div>
  );
}
