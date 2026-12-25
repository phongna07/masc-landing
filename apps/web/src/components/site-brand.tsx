import type { Route } from "next";
import Link from "next/link";

import { BrandLogo } from "@/components/hero-brand-logo";

/** The logo and name at the start of every header. */
export default function SiteBrand({ href = "/", label }: { href?: Route; label: string }) {
	return <Link className="brand" href={href} aria-label={label}>
		<BrandLogo className="brand-logo" />
		<span className="brand-copy">Marketing All-Star Challenge 2026<br /><small>HYPERNOVA</small></span>
	</Link>;
}
