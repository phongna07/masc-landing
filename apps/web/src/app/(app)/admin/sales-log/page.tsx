import { canAccessAdminArea } from "@masc-landing/api/admin-roles";
import PageMessages from "@/i18n/page-messages";
import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../admin-auth";
import SalesLogs from "@/components/tickets/sales-logs";
import "@/components/tickets/tickets.css";

export const generateMetadata = () => adminPage("salesLog");

export default async function SalesLogPage() {
	const admin = await requireAdminArea("salesLog");
	return <PageMessages namespaces={["Tickets"]}>
		<div className="ticket-admin"><SalesLogs isRoot={canAccessAdminArea(admin.role, "tickets")} /></div>
	</PageMessages>;
}
