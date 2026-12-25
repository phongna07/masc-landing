import { setRequestLocale } from "next-intl/server";

import Home, { homeMetadata } from "../../home";

export const metadata = homeMetadata("en");

// Keeps the season's phase and the countdown's starting point recent.
export const revalidate = 300;

export default function EnglishHome() {
	setRequestLocale("en");
	return <Home locale="en" />;
}
