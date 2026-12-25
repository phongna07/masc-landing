"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";

import { getQueryClient } from "@/utils/trpc";

/** For the pages that load data in the browser. The public pages do without it, which keeps them smaller. */
export default function QueryProvider({ children }: { children: React.ReactNode }) {
	return <QueryClientProvider client={getQueryClient()}>
		{children}
		<ReactQueryDevtools />
	</QueryClientProvider>;
}
