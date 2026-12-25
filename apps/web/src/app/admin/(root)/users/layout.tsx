import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../../admin-auth";

export const generateMetadata = () => adminPage("users");

export default async function UsersAdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await requireAdminArea("users");

  return children;
}
