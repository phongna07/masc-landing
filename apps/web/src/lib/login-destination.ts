import type { Route } from "next";

/** Returns the value as a path on this site, or null when it could lead to another one. */
export function localPath(value: unknown): string | null {
	if (typeof value !== "string" || value.length > 1000 || !value.startsWith("/") || /[\\\u0000-\u0020\u007f]/.test(value)) return null;
	try {
		const url = new URL(value, "https://internal.invalid");
		// "/.//example.com" is normalised to "//example.com", which browsers read as another site.
		if (url.origin !== "https://internal.invalid" || url.pathname.startsWith("//")) return null;
		return `${url.pathname}${url.search}${url.hash}`;
	} catch { return null; }
}

// Shared by the server redirect, OAuth callback and popup opener.
export function loginDestination(value: unknown): Route {
	const destination = localPath(value);
	if (!destination) return "/dashboard";
	try {
		// The path is decoded once to catch a hidden login, API or off-site address.
		const decoded = decodeURIComponent(destination);
		const path = localPath(decoded);
		if (!path || /%[0-9a-f]{2}/i.test(decoded) || path.startsWith("/login") || path === "/api" || path.startsWith("/api/")) return "/dashboard";
		return destination as Route;
	} catch { return "/dashboard"; }
}
