import { listRoundSummaries } from "@masc-landing/api/round-store";

import { RoundsProvider } from "@/components/rounds-provider";
import PageMessages from "@/i18n/page-messages";
import { privatePage } from "@/lib/page-metadata";

import { requireAdmin } from "./admin-auth";
import AdminShell from "./admin-shell";

export const generateMetadata = () => privatePage("admin");

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const admin = await requireAdmin();

  return <RoundsProvider rounds={await listRoundSummaries()}>
    <PageMessages namespaces={["Admin", "Dashboard", "EntranceInfo", "Tickets"]}><AdminShell role={admin.role}>{children}</AdminShell></PageMessages>
  </RoundsProvider>;
}
