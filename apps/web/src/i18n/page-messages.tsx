import type { Messages } from "next-intl";
import { getMessages } from "next-intl/server";

import AddMessages from "./add-messages";

/** A whole namespace, or one section of it such as "Admin.mail". */
type MessagePath = { [Name in keyof Messages]: Name | `${Name}.${keyof Messages[Name] & string}` }[keyof Messages];
export type SelectedMessages = Record<string, string | Record<string, unknown>>;

/** Used by components that can appear on any page. The root layout sends them. */
export const commonNamespaces = ["Errors", "FileInput", "LanguageSwitcher", "RoundLabels", "UserMenu"] as const satisfies MessagePath[];

/**
 * Sends the browser only the translations a group of pages uses, in addition to those the layouts
 * above it send. page-messages.test.mjs checks that no page misses one.
 */
export default async function PageMessages({ namespaces, children }: { namespaces: readonly MessagePath[]; children: React.ReactNode }) {
	const messages: SelectedMessages = await getMessages();
	const selected: SelectedMessages = {};
	for (const path of namespaces) {
		const [name, section] = path.split(".") as [string, string?];
		const namespace = messages[name] as Record<string, unknown>;
		selected[name] = section ? { ...selected[name] as Record<string, unknown>, [section]: namespace[section] } : namespace;
	}
	return <AddMessages messages={selected}>{children}</AddMessages>;
}
