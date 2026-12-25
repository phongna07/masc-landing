"use client";

import { env } from "@masc-landing/env/web";
import { Button } from "@masc-landing/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownIcon, ArrowRightIcon, MegaphoneIcon, TicketIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";

import { BrandLogo } from "@/components/hero-brand-logo";
import LanguageSwitcher from "@/components/language-switcher";
import UserMenu from "@/components/user-menu";
import { useRoundLabel } from "@/hooks/use-round-label";
import { trpc } from "@/utils/trpc";
import { StateCard } from "./dashboard-parts";
import PromotionAnnouncements from "./promotion-announcements";
import { RoundDashboard } from "./round-dashboard";
import { RoundHub } from "./round-hub";
import type { Memberships, PublicRound, Session, SubmissionStatuses, UploadLimits, UserAnnouncements } from "./types";

export default function Dashboard({ session, activeRound, initialRounds, initialMemberships, initialSubmissionStatuses,
  initialUploadLimits, initialUserAnnouncements, showTicketSale }: {
    session: Session;
    activeRound: string | null;
    initialRounds: PublicRound[];
    initialMemberships: Memberships;
    initialSubmissionStatuses: SubmissionStatuses;
    initialUploadLimits: UploadLimits;
    initialUserAnnouncements: UserAnnouncements;
    showTicketSale: boolean;
  }) {
  const t = useTranslations("Dashboard");
  const roundLabel = useRoundLabel();
  // The server provides the first data, so a failed refresh keeps showing it instead of an error.
  // That data is fresh when the page opens, so nothing is requested again for the first half minute.
  const staleTime = 30_000;
  const rounds = useQuery({ ...trpc.registration.rounds.queryOptions(), initialData: initialRounds, staleTime });
  const memberships = useQuery({ ...trpc.registration.memberships.queryOptions(), initialData: initialMemberships, staleTime });
  const submissionStatuses = useQuery({
    ...trpc.roundSubmission.statuses.queryOptions(),
    initialData: initialSubmissionStatuses,
    staleTime,
  });
  const uploadLimits = useQuery({ ...trpc.uploadLimits.queryOptions(), initialData: initialUploadLimits, staleTime });
  const round = activeRound ? rounds.data.find((candidate) => candidate.id === activeRound) ?? null : null;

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

      <main className="dashboard-main" id="main-content">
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

        {showTicketSale && !activeRound && <section className="dashboard-ticket-promo" aria-labelledby="dashboard-ticket-promo-title">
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

        {!activeRound ? <RoundHub rounds={rounds.data} memberships={memberships.data}
          submissionStatuses={submissionStatuses.data} />
          : round ? <RoundDashboard round={round} session={session} uploadLimits={uploadLimits.data} />
            : <StateCard title={t("hub.notEligible")} description={t("errors.loadDescription")} retry={() => rounds.refetch()} />}
      </main>
    </div>
  );
}
