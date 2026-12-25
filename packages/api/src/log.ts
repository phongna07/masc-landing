import { TRPCError } from "@trpc/server";

type Details = Record<string, string | number | boolean | null | undefined>;

/**
 * Describes an error without its message. Database and provider messages can quote the failing row or
 * request, which may hold admission codes, bank details, emails or keys.
 */
export function describeError(error: unknown) {
	const chain: string[] = [];
	let code: string | undefined;
	let location: string | undefined;
	for (let current = error, depth = 0; current instanceof Error && depth < 4; current = current.cause, depth += 1) {
		chain.push(current.name || "Error");
		if (code === undefined && "code" in current && (typeof current.code === "string" || typeof current.code === "number")) code = String(current.code);
		// The first line of a stack repeats the message, so only keep the frames.
		location ??= current.stack?.split("\n").find((line) => /^\s+at /.test(line) && !line.includes("node_modules"))?.trim();
	}
	// A failed WebSocket rejects with an event instead of an Error, so name its class.
	const fallback = typeof error === "object" && error ? error.constructor?.name ?? "object" : typeof error;
	return { error: chain.join(" < ") || fallback, code, location };
}

/** Writes one JSON line per failure, so the hosting provider can search and alert on `event`. */
export function logError(event: string, error: unknown, details: Details = {}) {
	console.error(JSON.stringify({ level: "error", event, ...details, ...describeError(error) }));
}

export function logInfo(event: string, details: Details = {}) {
	console.log(JSON.stringify({ level: "info", event, ...details }));
}

/** Runs work whose raw errors must not reach the browser, recording the ones that were unexpected. */
export async function withSafeErrors<T>(event: string, work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		if (error instanceof TRPCError) throw error;
		logError(event, error);
		throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "operationFailed" });
	}
}
