import PageMessages from "@/i18n/page-messages";
import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../../admin-auth";

export const generateMetadata = () => adminPage("activityLogs");

export default async function ActivityLogAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await requireAdminArea("activityLogs");

  return <PageMessages namespaces={["Admin.activityLog"]}>{children}</PageMessages>;
}
