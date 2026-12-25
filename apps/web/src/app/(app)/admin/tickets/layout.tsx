import PageMessages from "@/i18n/page-messages";
import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../admin-auth";
import TicketNavigation from "@/components/tickets/ticket-navigation";
import "@/components/tickets/tickets.css";

export const generateMetadata = () => adminPage("tickets");

export default async function TicketAdminLayout({ children }: { children: React.ReactNode }) {
	await requireAdminArea("tickets");
	return <PageMessages namespaces={["Tickets"]}>
		<div className="ticket-admin"><TicketNavigation admin />{children}</div>
	</PageMessages>;
}
