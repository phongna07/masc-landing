import { listRoundSummaries } from "@masc-landing/api/round-store";

import { RoundsProvider } from "@/components/rounds-provider";

import { requireAdmin } from "./admin-auth";
import AdminShell from "./admin-shell";

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const admin = await requireAdmin();

  return <RoundsProvider rounds={await listRoundSummaries()}>
    <AdminShell role={admin.role}>{children}</AdminShell>
  </RoundsProvider>;
}
