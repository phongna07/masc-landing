import { useEffect, useState } from "react";

const prefix = "registration-draft:";

/**
 * Keeps the text of an unfinished registration in this browser tab. Teammates' details are personal, so
 * the draft is not written to longer-lived storage, and signing out removes it. Files cannot be stored.
 */
export function useRegistrationDraft<Draft extends object>(userId: string, round: string) {
	const key = `${prefix}${userId}:${round}`;
	const [restored] = useState<Partial<Draft> | null>(() => {
		if (typeof window === "undefined") return null;
		try {
			const saved: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? "null");
			return saved && typeof saved === "object" ? saved as Partial<Draft> : null;
		} catch { return null; }
	});
	return {
		restored,
		clear: () => { try { window.sessionStorage.removeItem(key); } catch { /* Storage is unavailable. */ } },
		key,
	};
}

/** Saves the draft after every change and asks before the page is closed with unsent work. */
export function useSaveRegistrationDraft(key: string, draft: object, hasFiles: boolean, finished: boolean) {
	const serialized = JSON.stringify(draft);
	const [initial] = useState(serialized);
	const changed = hasFiles || serialized !== initial;
	useEffect(() => {
		if (finished || serialized === initial) return;
		try { window.sessionStorage.setItem(key, serialized); } catch { /* Storage is full or unavailable. */ }
	}, [key, serialized, initial, finished]);
	useEffect(() => {
		if (!changed || finished) return;
		const warn = (event: BeforeUnloadEvent) => event.preventDefault();
		window.addEventListener("beforeunload", warn);
		return () => window.removeEventListener("beforeunload", warn);
	}, [changed, finished]);
}

export function clearRegistrationDrafts() {
	try {
		for (const key of Object.keys(window.sessionStorage)) if (key.startsWith(prefix)) window.sessionStorage.removeItem(key);
	} catch { /* Storage is unavailable. */ }
}
