import TicketShell from "@/components/tickets/ticket-shell";
import { privatePage } from "@/lib/page-metadata";
import { requireTicketBuyer } from "@/lib/ticket-session";
import MyTickets from "./my-tickets";

export const generateMetadata = () => privatePage("myTickets");

export default async function MyTicketsPage() {
	await requireTicketBuyer("/my-tickets");
	return <TicketShell showNavigation={false}><MyTickets /></TicketShell>;
}
