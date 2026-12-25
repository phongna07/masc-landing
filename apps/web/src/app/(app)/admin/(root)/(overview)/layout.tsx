import PageMessages from "@/i18n/page-messages";
import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../../admin-auth";

export const generateMetadata = () => adminPage("overview");

export default async function OverviewAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await requireAdminArea("overview");

  return <PageMessages namespaces={["Admin.overview", "Admin.rounds"]}>{children}</PageMessages>;
}
