import { setRequestLocale } from "next-intl/server";

import RootDocument, { rootMetadata } from "@/components/root-document";

export { viewport } from "@/components/root-document";

export const generateMetadata = () => rootMetadata("vi");

/** The Vietnamese landing page. Its address sets the language, so the page can be cached for everyone. */
export default function VietnameseLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	setRequestLocale("vi");
	return <RootDocument locale="vi">{children}</RootDocument>;
}
