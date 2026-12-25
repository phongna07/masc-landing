import { listRoundSummaries } from "@masc-landing/api/round-store";

import QueryProvider from "@/components/query-provider";
import { RoundsProvider } from "@/components/rounds-provider";
import PageMessages from "@/i18n/page-messages";
import { privatePage } from "@/lib/page-metadata";

import { requireAdmin } from "./admin-auth";
import AdminShell from "./admin-shell";
import "@/styles/pages/admin.css";

export const generateMetadata = () => privatePage("admin");

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const admin = await requireAdmin();

  return <RoundsProvider rounds={await listRoundSummaries()}>
    <PageMessages namespaces={[
      "Admin.actions", "Admin.detail", "Admin.errors", "Admin.eyebrow", "Admin.fields", "Admin.nav", "Admin.pagination",
      "Admin.roles", "Admin.stats", "Admin.tabs", "Admin.title", "Admin.values", "Admin.worker",
    ]}><QueryProvider><AdminShell role={admin.role}>{children}</AdminShell></QueryProvider></PageMessages>
  </RoundsProvider>;
}
