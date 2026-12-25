import { setRequestLocale } from "next-intl/server";

import Home, { homeMetadata } from "../home";

export const metadata = homeMetadata("vi");

// Keeps the season's phase and the countdown's starting point recent.
export const revalidate = 300;

export default function VietnameseHome() {
	setRequestLocale("vi");
	return <Home locale="vi" />;
}
