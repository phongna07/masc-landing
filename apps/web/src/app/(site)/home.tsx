import { getHomeCountdownSettings, HOME_COUNTDOWN_CACHE_TAG } from "@masc-landing/api/home-countdown-settings";
import type { Metadata } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { unstable_cache } from "next/cache";
import { getTranslations } from "next-intl/server";

import { homePath, type Locale } from "@/i18n/config";
import { seasonRounds } from "@/lib/season";
import { facebookPageUrl, siteUrl } from "@/lib/site";
import HomePage from "./home-page";
import "@/styles/pages/home.css";

const getCachedHomeCountdownSettings = unstable_cache(
	getHomeCountdownSettings,
	[HOME_COUNTDOWN_CACHE_TAG],
	{ tags: [HOME_COUNTDOWN_CACHE_TAG], revalidate: 3600 },
);

/** The build also runs without a database, as in CI. The page then leaves the countdown out until it is next refreshed. */
async function countdownSettings() {
	try {
		return await getCachedHomeCountdownSettings();
	} catch (error) {
		if (process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD) throw error;
		console.warn("The landing page was built without its countdown because the settings could not be read.");
		return null;
	}
}

export function homeMetadata(locale: Locale): Metadata {
	return { alternates: { canonical: homePath(locale), languages: { vi: homePath("vi"), en: homePath("en"), "x-default": homePath("vi") } } };
}

export default async function Home({ locale }: { locale: Locale }) {
	const [settings, t] = await Promise.all([countdownSettings(), getTranslations({ locale, namespace: "Metadata" })]);
	const event = {
		"@context": "https://schema.org",
		"@type": "Event",
		name: "Marketing All-Star Challenge 2026: Hypernova",
		description: t("description"),
		url: new URL(homePath(locale), siteUrl).href,
		image: `${siteUrl}/preview.png`,
		inLanguage: locale,
		startDate: seasonRounds[0].startsAt.slice(0, 10),
		// The finale lasts one day.
		endDate: seasonRounds[seasonRounds.length - 1]!.startsAt.slice(0, 10),
		eventStatus: "https://schema.org/EventScheduled",
		location: { "@type": "Place", name: "Việt Nam", address: { "@type": "PostalAddress", addressCountry: "VN" } },
		organizer: { "@type": "Organization", name: "Kotler Klub - VinUni House of Marketers", url: facebookPageUrl },
	};
	return <>
		{/* biome-ignore lint/security/noDangerouslySetInnerHtml: search engines need plain JSON here. It holds only our own text, with "<" escaped. */}
		<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(event).replaceAll("<", "\\u003c") }} />
		<HomePage locale={locale} now={Date.now()} countdown={settings && {
			openAt: settings.openAt,
			closeAt: settings.closeAt,
			copy: settings[locale],
		}} />
	</>;
}
