import { Button } from "@masc-landing/ui/components/button";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import StatusPage from "@/components/status-page";

export async function generateMetadata() {
	const t = await getTranslations("Errors");
	return { title: t("notFound.title") };
}

export default async function NotFound() {
	const t = await getTranslations("Errors");
	return <StatusPage code="404" title={t("notFound.title")} description={t("notFound.description")}>
		<Button nativeButton={false} render={<Link href="/" />}>{t("home")}</Button>
		<Button variant="outline" nativeButton={false} render={<Link href="/dashboard" />}>{t("dashboard")}</Button>
	</StatusPage>;
}
