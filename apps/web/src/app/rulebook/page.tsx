import { env } from "@masc-landing/env/web";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import CompetitionRulebook from "@/components/competition-rulebook";
import SiteHeader from "@/components/site-header";
import PageMessages from "@/i18n/page-messages";
import { seasonStatus } from "@/lib/season";
import "@/styles/pages/auth.css";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("Metadata");
	return { title: t("pages.rulebook"), description: t("rulebookDescription"), alternates: { canonical: "/rulebook" } };
}

export default async function RulebookPage() {
	const [t, locale] = await Promise.all([getTranslations("Metadata"), getLocale()]);
	return <PageMessages namespaces={["Home.header"]}>
		<div className="rulebook-page">
			<SiteHeader showTickets={env.NEXT_PUBLIC_IS_SELLING_TICKETS_OPENED && !seasonStatus(Date.now()).ended} />
			<main id="main-content">
				{locale === "en" && <p className="rulebook-language-note">{t("rulebookLanguageNote")}</p>}
				<CompetitionRulebook />
			</main>
		</div>
	</PageMessages>;
}
