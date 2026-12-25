"use client";

import { useTranslations } from "next-intl";
import { Skeleton } from "@masc-landing/ui/components/skeleton";
import { AlertCircleIcon, TicketIcon } from "lucide-react";

import Pager from "@/components/pager";

export function TicketHeading({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
	const t = useTranslations("Tickets");
	return <div className="dashboard-heading-row ticket-page-heading">
		<div className="dashboard-heading"><p className="dashboard-eyebrow">{t("eyebrow")}</p><h1>{title}</h1>{description && <p>{description}</p>}</div>
		{action}
	</div>;
}

export function TicketLoading() {
	const t = useTranslations("Tickets");
	return <div className="ticket-loading" role="status"><span className="sr-only">{t("loading")}</span><Skeleton className="h-12 w-2/3" /><div className="ticket-grid"><Skeleton className="h-48 w-full" /><Skeleton className="h-48 w-full" /></div></div>;
}

export function TicketEmpty({ message }: { message: string }) {
	return <div className="ticket-empty"><TicketIcon aria-hidden="true" /><p>{message}</p></div>;
}

export function TicketError({ error }: { error: { message: string } | null | undefined }) {
	const t = useTranslations("Tickets");
	if (!error) return null;
	return <div className="ticket-error" role="alert"><AlertCircleIcon aria-hidden="true" /><p>{t.has(`errors.${error.message}`) ? t(`errors.${error.message}`) : t("errors.operationFailed")}</p></div>;
}

export function Pagination({ page, total, pageSize, setPage, showTotal = true }: { page: number; total: number; pageSize: number; setPage: (page: number) => void; showTotal?: boolean }) {
	const t = useTranslations("Tickets");
	return <Pager label={t("pagination")} previousLabel={t("previous")} nextLabel={t("next")}
		position={showTotal ? t("page", { page: page + 1, total }) : t("pageNumber", { page: page + 1 })}
		onPrevious={page > 0 && (() => setPage(page - 1))} onNext={(page + 1) * pageSize < total && (() => setPage(page + 1))} />;
}
