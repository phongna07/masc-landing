import { canAccessAdminArea } from "@masc-landing/api/admin-roles";
import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../admin-auth";
import CheckInScanner from "./check-in-scanner";
import RecentCheckIns from "./recent-check-ins";
import "@/components/tickets/tickets.css";

export const generateMetadata = () => adminPage("checkIn");

export default async function CheckInPage() {
	const admin = await requireAdminArea("checkIn");
	return <div className="ticket-admin"><CheckInScanner isRoot={canAccessAdminArea(admin.role, "tickets")} /><RecentCheckIns /></div>;
}
