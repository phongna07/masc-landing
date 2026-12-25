import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../../admin-auth";

export const generateMetadata = () => adminPage("activityLogs");

export default async function ActivityLogAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await requireAdminArea("activityLogs");

  return children;
}
