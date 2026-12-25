"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@masc-landing/ui/components/dropdown-menu";
import { MenuIcon } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { useSignedIn } from "@/lib/session-status";
import { facebookPageUrl } from "@/lib/site";
import { BrandLogo } from "@/components/hero-brand-logo";
import LanguageSwitcher from "@/components/language-switcher";
import SessionAwareLink from "@/components/session-aware-link";

const UserMenu = dynamic(() => import("@/components/user-menu"));

type SiteHeaderProps = {
  landingPage?: boolean;
  showTickets: boolean;
};

export default function SiteHeader({ landingPage = false, showTickets }: SiteHeaderProps) {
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
        <a href={facebookPageUrl} target="_blank" rel="noopener">{t("news")}</a>
      </nav>
      <div className="header-actions">
        {showTickets && (
          <SessionAwareLink className="header-cta header-ticket-link" destination="/tickets" signedInLabel={t("tickets")} signedOutLabel={t("tickets")} />
        )}
        {signedIn ? (
          <UserMenu />
        ) : (
          // Holds its place while the session is checked, so the header does not shift.
          <Link className="header-login" href="/login" data-pending={signedIn === undefined ? "" : undefined}>{t("login")}</Link>
        )}
        <LanguageSwitcher />
        <DropdownMenu>
          <DropdownMenuTrigger className="site-menu-button" aria-label={t("openMenu")}>
            <MenuIcon aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="site-menu">
            <DropdownMenuItem render={<a href={sectionHref("#about")} />}>{t("lookingBack")}</DropdownMenuItem>
            <DropdownMenuItem render={<a href={sectionHref("#journey")} />}>{t("competitionTimeline")}</DropdownMenuItem>
            <DropdownMenuItem render={<Link href="/rulebook" />}>{t("rulebook")}</DropdownMenuItem>
            <DropdownMenuItem render={<a href={facebookPageUrl} target="_blank" rel="noopener" />}>{t("news")}</DropdownMenuItem>
            {signedIn
              ? <DropdownMenuItem render={<Link href="/dashboard" />}>{t("dashboard")}</DropdownMenuItem>
              : <DropdownMenuItem render={<Link href="/login" />}>{t("login")}</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
