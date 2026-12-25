"use client";

import { useTranslations } from "next-intl";

import { AdminHeading } from "@/app/(app)/admin/admin-state";

/** Separate from TicketHeading, because only admin pages receive the admin translations. */
export default function AdminTicketHeading({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
	const t = useTranslations("Admin");
	return <div className="admin-heading-actions ticket-page-heading">
		<AdminHeading eyebrow={t("eyebrow")} title={title} description={description} />
		{action}
	</div>;
}
