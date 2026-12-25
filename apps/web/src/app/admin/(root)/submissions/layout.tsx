import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "@/app/admin/admin-auth";

export const generateMetadata = () => adminPage("submissions");

export default async function SubmissionsAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await requireAdminArea("rounds");

  return children;
}
