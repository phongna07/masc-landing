import { canAccessAdminArea } from "@masc-landing/api/admin-roles";
import PageMessages from "@/i18n/page-messages";
import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../admin-auth";
import CheckInScanner from "./check-in-scanner";
import RecentCheckIns from "./recent-check-ins";
import "@/components/tickets/tickets.css";

export const generateMetadata = () => adminPage("checkIn");

export default async function CheckInPage() {
	const admin = await requireAdminArea("checkIn");
	return <PageMessages namespaces={["Tickets"]}>
		<div className="ticket-admin"><CheckInScanner isRoot={canAccessAdminArea(admin.role, "tickets")} /><RecentCheckIns /></div>
	</PageMessages>;
}
