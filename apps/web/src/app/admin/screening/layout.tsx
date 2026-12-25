import PageMessages from "@/i18n/page-messages";
import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../admin-auth";

export const generateMetadata = () => adminPage("screening");

export default async function ScreeningLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	await requireAdminArea("screening");
	return <PageMessages namespaces={["Admin.screening", "Admin.teams"]}>{children}</PageMessages>;
}
