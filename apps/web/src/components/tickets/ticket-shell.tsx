import Link from "next/link";
import { getTranslations } from "next-intl/server";
import AppNavbar from "@/components/app-navbar";
import TicketNavigation from "./ticket-navigation";
import "./tickets.css";

export default async function TicketShell({ children, showNavigation = true }: { children: React.ReactNode; showNavigation?: boolean }) {
	const t = await getTranslations("Dashboard");
	const ticketT = await getTranslations("Tickets");
	return <div className="dashboard-page ticket-page">
		<AppNavbar className="ticket-navbar" homeLabel={t("nav.homeLabel")}>
			<Link href="/dashboard" className="language-trigger">{ticketT("dashboard")}</Link>
		</AppNavbar>
		{showNavigation && <div className="ticket-nav-container"><TicketNavigation /></div>}
		<main className="dashboard-main ticket-main" id="main-content">{children}</main>
	</div>;
}
