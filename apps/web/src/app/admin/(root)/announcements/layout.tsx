import PageMessages from "@/i18n/page-messages";
import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../../admin-auth";

export const generateMetadata = () => adminPage("announcements");

export default async function AnnouncementsAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await requireAdminArea("announcements");

  return <PageMessages namespaces={["Admin.announcements"]}>{children}</PageMessages>;
}
