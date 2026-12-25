import PageMessages from "@/i18n/page-messages";
import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "@/app/(app)/admin/admin-auth";

export const generateMetadata = () => adminPage("submissions");

export default async function SubmissionsAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await requireAdminArea("rounds");

  return <PageMessages namespaces={["Admin.feedback", "Admin.round", "Admin.rounds", "Admin.submissions"]}>{children}</PageMessages>;
}
