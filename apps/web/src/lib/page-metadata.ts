import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

/** A signed-in page's title. These pages are private, so search engines should not list them. */
export async function privatePage(title: "login" | "dashboard" | "tickets" | "myTickets" | "order" | "admin"): Promise<Metadata> {
	const t = await getTranslations("Metadata");
	return { title: t(`pages.${title}`), robots: { index: false, follow: false } };
}

type Tab = "overview" | "announcements" | "users" | "activityLogs" | "teams" | "mail" | "submissions" | "tickets" | "checkIn" | "salesLog"
	| "screening" | "rounds" | "entranceInfo" | "manageAdmins";

/** An admin section's title, using its menu label. */
export async function adminPage(tab: Tab): Promise<Metadata> {
	const t = await getTranslations("Admin");
	return { title: `${t(`tabs.${tab}`)} · ${t("title")}` };
}
