import { isAdminEmail } from "@masc-landing/api/admin-access";
import { listRoundSummaries } from "@masc-landing/api/round-store";
import { redirect } from "next/navigation";

import { RoundsProvider } from "@/components/rounds-provider";
import PageMessages from "@/i18n/page-messages";
import { privatePage } from "@/lib/page-metadata";
import { getServerSession } from "@/lib/server-session";

export const generateMetadata = () => privatePage("dashboard");

export default async function DashboardLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	const session = await getServerSession();

	if (session?.user && (await isAdminEmail(session.user.email))) {
		redirect("/admin");
	}

	return <RoundsProvider rounds={await listRoundSummaries()}><PageMessages namespaces={["Dashboard"]}>{children}</PageMessages></RoundsProvider>;
}
