import QueryProvider from "@/components/query-provider";
import PageMessages from "@/i18n/page-messages";
import "@/styles/pages/dashboard.css";

export default function TicketsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	return <PageMessages namespaces={["Tickets"]}><QueryProvider>{children}</QueryProvider></PageMessages>;
}
