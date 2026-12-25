import { type Messages, NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";

type Namespace = keyof Messages;

/** Used by components that can appear on any page. */
export const commonNamespaces = ["Errors", "FileInput", "LanguageSwitcher", "RoundLabels", "UserMenu"] as const satisfies Namespace[];

/**
 * Sends the browser only the translations a group of pages uses. Client components inside it can use
 * the listed namespaces and the common ones; page-messages.test.mjs checks that none is missing.
 */
export default async function PageMessages({ namespaces, children }: { namespaces: readonly Namespace[]; children: React.ReactNode }) {
	const messages = await getMessages();
	const selected = Object.fromEntries([...commonNamespaces, ...namespaces].map((namespace) => [namespace, messages[namespace]]));
	return <NextIntlClientProvider messages={selected}>{children}</NextIntlClientProvider>;
}
