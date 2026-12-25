"use client";

import { type Messages, NextIntlClientProvider, useLocale, useMessages } from "next-intl";

import type { SelectedMessages } from "./page-messages";

/** Adds translations to the ones that are already available, one section at a time. */
export default function AddMessages({ messages, children }: { messages: SelectedMessages; children: React.ReactNode }) {
	const locale = useLocale();
	const available = useMessages() as SelectedMessages;
	const combined = { ...available };
	for (const [name, sections] of Object.entries(messages)) {
		combined[name] = { ...combined[name] as Record<string, unknown>, ...sections as Record<string, unknown> };
	}
	return <NextIntlClientProvider locale={locale} messages={combined as Messages}>{children}</NextIntlClientProvider>;
}
