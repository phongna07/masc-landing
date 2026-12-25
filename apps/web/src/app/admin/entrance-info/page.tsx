import { canAccessAdminArea } from "@masc-landing/api/admin-roles";

import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../admin-auth";
import EntranceInfo from "./entrance-info";
import "@/components/tickets/tickets.css";

export const generateMetadata = () => adminPage("entranceInfo");

export default async function EntranceInfoPage() {
	const admin = await requireAdminArea("entranceInfo");
	return <div className="ticket-admin"><EntranceInfo seesTicketAdminColumns={canAccessAdminArea(admin.role, "tickets")} /></div>;
}
