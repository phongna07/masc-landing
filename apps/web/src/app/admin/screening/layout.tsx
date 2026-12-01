import { requireAdminArea } from "../admin-auth";

export default async function ScreeningLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	await requireAdminArea("screening");
	return children;
}
