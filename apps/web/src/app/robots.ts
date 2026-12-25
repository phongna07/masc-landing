import type { MetadataRoute } from "next";

import { siteUrl } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
	return {
		rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/dashboard", "/login", "/my-tickets", "/sales-log", "/tickets"] },
		sitemap: `${siteUrl}/sitemap.xml`,
	};
}
