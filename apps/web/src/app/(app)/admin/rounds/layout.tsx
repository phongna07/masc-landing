import PageMessages from "@/i18n/page-messages";
import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../admin-auth";

export const generateMetadata = () => adminPage("rounds");

export default async function RoundConfigLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	await requireAdminArea("roundConfig");
	return <PageMessages namespaces={["Admin.rounds"]}>{children}</PageMessages>;
}
