import PageMessages from "@/i18n/page-messages";
import { privatePage } from "@/lib/page-metadata";
import { getFreshServerSession } from "@/lib/server-session";
import { loginDestination } from "@/lib/login-destination";
import GoogleCallbackClient from "./google-callback-client";
import "@/styles/pages/auth.css";

export const generateMetadata = () => privatePage("login");

export default async function GoogleCallbackPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; popup?: string }> }) {
	const params = await searchParams;
	const session = await getFreshServerSession();
	return <PageMessages namespaces={["Auth"]}><GoogleCallbackClient next={loginDestination(params.next)} success={Boolean(session?.user) && !params.error} popup={params.popup === "1"} /></PageMessages>;
}
