import PageMessages from "@/i18n/page-messages";
import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../admin-auth";

export const generateMetadata = () => adminPage("teams");

export default async function TeamsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	await requireAdminArea("teams");
	return <PageMessages namespaces={["Admin.rounds", "Admin.teams"]}>{children}</PageMessages>;
}
