"use client";

import { Button } from "@masc-landing/ui/components/button";
import { RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import StatusPage from "@/components/status-page";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
	const t = useTranslations("Errors");
	return <StatusPage title={t("failed.title")} description={t("failed.description")}>
		<Button onClick={reset}><RefreshCwIcon aria-hidden="true" />{t("retry")}</Button>
		{/* A full page load also recovers from an outdated or broken client state. */}
		<Button variant="outline" nativeButton={false} render={<a href="/" />}>{t("home")}</Button>
		{error.digest && <small>{t("reference", { code: error.digest })}</small>}
	</StatusPage>;
}
