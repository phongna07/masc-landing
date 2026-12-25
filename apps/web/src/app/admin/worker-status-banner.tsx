"use client";

import { useQuery } from "@tanstack/react-query";
import { TriangleAlertIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { trpc } from "@/utils/trpc";
import { formatDate } from "./admin-state";

/** Warns ticket administrators when payments and emails are no longer being processed in the background. */
export default function WorkerStatusBanner() {
	const t = useTranslations("Admin.worker");
	const locale = useLocale();
	const health = useQuery(trpc.tickets.workerHealth.queryOptions(undefined, { refetchInterval: 60_000, retry: false }));
	if (!health.data || health.data.state === "ok") return null;
	const { state, lastSucceededAt, overdueOrders, overdueEmails, queuedCampaignEmails } = health.data;
	return <div className="admin-worker-banner" role="alert">
		<TriangleAlertIcon aria-hidden="true" />
		<div><strong>{t(`${state}.title`)}</strong><p>{t(`${state}.description`)}</p>
			<p>{lastSucceededAt ? t("lastSuccess", { time: formatDate(lastSucceededAt, locale) }) : t("neverSucceeded")}
				{" "}{t("waiting", { orders: overdueOrders, emails: overdueEmails + queuedCampaignEmails })}</p></div>
	</div>;
}
