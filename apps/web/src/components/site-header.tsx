"use client";

import { env } from "@masc-landing/env/web";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { useSignedIn } from "@/lib/session-status";
import { BrandLogo } from "@/components/hero-brand-logo";
import LanguageSwitcher from "@/components/language-switcher";
import SessionAwareLink from "@/components/session-aware-link";

const UserMenu = dynamic(() => import("@/components/user-menu"));

type SiteHeaderProps = {
  landingPage?: boolean;
};

export default function SiteHeader({ landingPage = false }: SiteHeaderProps) {
  const t = useTranslations("Home.header");
  const signedIn = useSignedIn();
  const homeHref = landingPage ? "#top" : "/";
  const sectionHref = (hash: string) => (landingPage ? hash : `/${hash}`);

  return (
    <header className="site-header">
      <a className="brand" href={homeHref} aria-label={t("backToTop")}>
        <BrandLogo className="brand-logo" />
        <span className="brand-copy">
          Marketing All-Star Challenge 2026
          <br />
          <small>HYPERNOVA</small>
        </span>
      </a>
      <nav aria-label={t("navigationLabel")}>
        <a href={sectionHref("#about")}>{t("lookingBack")}</a>
        <a href={sectionHref("#journey")}>{t("competitionTimeline")}</a>
        <a href="https://www.facebook.com/MarketingAllStarChallenge" target="_blank" rel="noopener">{t("news")}</a>
      </nav>
      <div className="header-actions">
        {env.NEXT_PUBLIC_IS_SELLING_TICKETS_OPENED && (
          <SessionAwareLink className="header-cta header-ticket-link" destination="/tickets" signedInLabel={t("tickets")} signedOutLabel={t("tickets")} />
        )}
        {signedIn !== undefined && (
          signedIn ? (
            <UserMenu />
          ) : (
            <Link className="header-login" href="/login">{t("login")}</Link>
          )
        )}
        <LanguageSwitcher />
      </div>
    </header>
  );
}
