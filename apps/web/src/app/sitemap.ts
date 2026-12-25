import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site";

/** The landing page is the only page visitors can read without signing in. */
export default function sitemap(): MetadataRoute.Sitemap {
	return [{ url: siteUrl, changeFrequency: "weekly", priority: 1 }];
}
