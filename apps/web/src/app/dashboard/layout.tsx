import { isAdminEmail } from "@masc-landing/api/admin-access";
import { listRoundSummaries } from "@masc-landing/api/round-store";
import { redirect } from "next/navigation";

import { RoundsProvider } from "@/components/rounds-provider";
import { getServerSession } from "@/lib/server-session";

export default async function DashboardLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	const session = await getServerSession();

	if (session?.user && (await isAdminEmail(session.user.email))) {
		redirect("/admin");
	}

	return <RoundsProvider rounds={await listRoundSummaries()}>{children}</RoundsProvider>;
}
