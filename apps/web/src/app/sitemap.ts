import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site";

/** The pages visitors can read without signing in. */
export default function sitemap(): MetadataRoute.Sitemap {
	return [{ url: siteUrl, changeFrequency: "weekly", priority: 1 }, { url: `${siteUrl}/rulebook`, changeFrequency: "monthly", priority: 0.5 }];
}
