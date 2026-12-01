import { requireAdminArea } from "../admin-auth";

export default async function RoundConfigLayout({ children }: Readonly<{ children: React.ReactNode }>) {
	await requireAdminArea("roundConfig");
	return children;
}
