import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site";

const homeLanguages = { vi: siteUrl, en: `${siteUrl}/en` };

/** The pages visitors can read without signing in. */
export default function sitemap(): MetadataRoute.Sitemap {
	return [
		{ url: homeLanguages.vi, changeFrequency: "weekly", priority: 1, alternates: { languages: homeLanguages } },
		{ url: homeLanguages.en, changeFrequency: "weekly", priority: 1, alternates: { languages: homeLanguages } },
		{ url: `${siteUrl}/rulebook`, changeFrequency: "monthly", priority: 0.5 },
	];
}
