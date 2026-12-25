import { setRequestLocale } from "next-intl/server";

import RootDocument, { rootMetadata } from "@/components/root-document";

export { viewport } from "@/components/root-document";

export const generateMetadata = () => rootMetadata("en");

/** The English landing page. Its address sets the language, so the page can be cached for everyone. */
export default function EnglishLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	setRequestLocale("en");
	return <RootDocument locale="en">{children}</RootDocument>;
}
