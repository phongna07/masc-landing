import { getLocale } from "next-intl/server";

import RootDocument, { rootMetadata } from "@/components/root-document";
import { isLocale, defaultLocale } from "@/i18n/config";

export { viewport } from "@/components/root-document";

/** These pages follow the language the visitor chose, which is kept in a cookie. */
async function visitorLocale() {
	const locale = await getLocale();
	return isLocale(locale) ? locale : defaultLocale;
}

export const generateMetadata = async () => rootMetadata(await visitorLocale());

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	return <RootDocument locale={await visitorLocale()}>{children}</RootDocument>;
}
