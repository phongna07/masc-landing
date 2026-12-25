import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../../admin-auth";

export const generateMetadata = () => adminPage("overview");

export default async function OverviewAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await requireAdminArea("overview");

  return children;
}
