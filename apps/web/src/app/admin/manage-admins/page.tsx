import { adminPage } from "@/lib/page-metadata";

import { requireAdminArea } from "../admin-auth";
import AdminManagement from "./admin-management";

export const generateMetadata = () => adminPage("manageAdmins");

export default async function ManageAdminsPage() {
	await requireAdminArea("manageAdmins");
	return <AdminManagement />;
}
