import PageMessages from "@/i18n/page-messages";

export default function TicketsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	return <PageMessages namespaces={["Tickets"]}>{children}</PageMessages>;
}
