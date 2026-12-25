import { useEffect, useState } from "react";

let request: Promise<boolean> | undefined;

async function isSignedIn() {
	const response = await fetch("/api/auth/get-session", { credentials: "include" });
	if (!response.ok) throw new Error("SESSION_UNAVAILABLE");
	const session: { user?: unknown } | null = await response.json();
	return Boolean(session?.user);
}

/**
 * Whether the visitor is signed in, or undefined while checking. Public pages use this instead of the
 * auth client, which is much larger. Signing in and out reload the page, so one check is enough.
 */
export function useSignedIn() {
	const [signedIn, setSignedIn] = useState<boolean>();
	useEffect(() => {
		let active = true;
		request ??= isSignedIn();
		request.then((value) => { if (active) setSignedIn(value); }).catch(() => {
			request = undefined;
			if (active) setSignedIn(false);
		});
		return () => { active = false; };
	}, []);
	return signedIn;
}
