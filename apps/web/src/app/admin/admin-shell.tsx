"use client";

import { canAccessAdminArea, type AdminArea, type AdminRole } from "@masc-landing/api/admin-roles";
import { ClipboardCheckIcon, FileTextIcon, HistoryIcon, LayersIcon, LayoutDashboardIcon, MailIcon, MegaphoneIcon, MenuIcon, UsersIcon, XIcon } from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { BrandLogo } from "@/components/hero-brand-logo";
import LanguageSwitcher from "@/components/language-switcher";
import UserMenu from "@/components/user-menu";
import WorkerStatusBanner from "./worker-status-banner";

const items = [
  { href: "/admin", key: "overview", area: "overview", icon: LayoutDashboardIcon },
  { href: "/admin/rounds", key: "rounds", area: "roundConfig", icon: LayersIcon },
  { href: "/admin/announcements", key: "announcements", area: "announcements", icon: MegaphoneIcon },
  { href: "/admin/manage-admins", key: "manageAdmins", area: "manageAdmins", icon: UsersIcon },
  { href: "/admin/users", key: "users", area: "users", icon: UsersIcon },
  { href: "/admin/activity-log", key: "activityLogs", area: "activityLogs", icon: HistoryIcon },
  { href: "/admin/teams", key: "teams", area: "teams", icon: UsersIcon },
  { href: "/admin/screening", key: "screening", area: "screening", icon: ClipboardCheckIcon },
  { href: "/admin/mail", key: "mail", area: "mail", icon: MailIcon },
  { href: "/admin/tickets", key: "tickets", area: "tickets", icon: FileTextIcon },
  { href: "/admin/sales-log", key: "salesLog", area: "salesLog", icon: FileTextIcon },
  { href: "/admin/entrance-info", key: "entranceInfo", area: "entranceInfo", icon: UsersIcon },
  { href: "/admin/check-in", key: "checkIn", area: "checkIn", icon: ClipboardCheckIcon },
  { href: "/admin/submissions", key: "submissions", area: "rounds", icon: FileTextIcon },
] as const;

export default function AdminShell({ children, role }: { children: React.ReactNode; role: AdminRole }) {
  const t = useTranslations("Admin");
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const visibleItems = items.filter((item) => canAccessAdminArea(role, item.area as AdminArea));

  return (
    <div className="admin-page">
      <header className="dashboard-navbar admin-navbar">
        <Link className="brand" href="/" aria-label={t("nav.homeLabel")}>
          <BrandLogo className="brand-logo" />
          <span className="brand-copy">Marketing All-Star Challenge 2026<br /><small>HYPERNOVA</small></span>
        </Link>
        <div className="dashboard-nav-actions">
          <LanguageSwitcher />
          <UserMenu />
          <button
            className="admin-menu-button"
            type="button"
            aria-label={t(open ? "nav.close" : "nav.open")}
            aria-expanded={open}
            onClick={() => setOpen((current) => !current)}
          >
            {open ? <XIcon aria-hidden="true" /> : <MenuIcon aria-hidden="true" />}
          </button>
        </div>
      </header>

      <div className="admin-layout">
        <aside className={`admin-sidebar${open ? " is-open" : ""}`} aria-label={t("nav.label")}>
          <div className="admin-sidebar-heading">
            <p>{t("eyebrow")}</p>
            <strong>{t("title")}</strong>
            <span className="admin-role-badge">{t(`roles.${role}`)}</span>
          </div>
          <nav>
            {visibleItems.map((item) => {
              const { href, icon: Icon } = item;
              const active = href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href as Route}
                  className={active ? "is-active" : undefined}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setOpen(false)}
                >
                  <Icon aria-hidden="true" /> {t(`tabs.${item.key}`)}
                </Link>
              );
            })}
          </nav>
        </aside>
        {open && <button className="admin-sidebar-backdrop" type="button" aria-label={t("nav.close")} onClick={() => setOpen(false)} />}
        <main className="admin-main" id="main-content">{canAccessAdminArea(role, "tickets") && <WorkerStatusBanner />}{children}</main>
      </div>
    </div>
  );
}
