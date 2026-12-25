import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../admin-auth";

export const generateMetadata = () => adminPage("mail");

export default async function MailLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	await requireAdminArea("mail");
	return children;
}
