import { env } from "@masc-landing/env/web";
import { redirect } from "next/navigation";

import PageMessages from "@/i18n/page-messages";
import { privatePage } from "@/lib/page-metadata";
import { seasonStatus } from "@/lib/season";
import { getServerSession } from "@/lib/server-session";
import { loginDestination } from "@/lib/login-destination";

import LoginPageClient from "./login-page-client";
import "@/styles/pages/auth.css";

export const generateMetadata = () => privatePage("login");

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = loginDestination((await searchParams).next);
  const session = await getServerSession();

  if (session?.user) {
    redirect(next);
  }

  return <PageMessages namespaces={["Auth", "Home.header"]}><LoginPageClient next={next}
    showTickets={env.NEXT_PUBLIC_IS_SELLING_TICKETS_OPENED && !seasonStatus(Date.now()).ended} /></PageMessages>;
}
