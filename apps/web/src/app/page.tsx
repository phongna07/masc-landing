import { getHomeCountdownSettings, HOME_COUNTDOWN_CACHE_TAG } from "@masc-landing/api/home-countdown-settings";
import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import { getLocale } from "next-intl/server";

import HomePage from "./home-page";
import "@/styles/pages/home.css";

const getCachedHomeCountdownSettings = unstable_cache(
	getHomeCountdownSettings,
	[HOME_COUNTDOWN_CACHE_TAG],
	{ tags: [HOME_COUNTDOWN_CACHE_TAG], revalidate: 3600 },
);

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function Home() {
	const [settings, locale] = await Promise.all([getCachedHomeCountdownSettings(), getLocale()]);
	return <HomePage now={Date.now()} countdown={{
		openAt: settings.openAt,
		closeAt: settings.closeAt,
		copy: locale === "en" ? settings.en : settings.vi,
	}} />;
}
