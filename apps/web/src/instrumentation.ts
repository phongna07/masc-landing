import type { Instrumentation } from "next";

/** Records every server error that Next.js handles, including those on pages, without personal data. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
	const { logError } = await import("@masc-landing/api/log");
	logError("request_failed", error, {
		// The route pattern, because the real path can contain ticket and order identifiers.
		route: context.routePath, routeType: context.routeType, method: request.method,
		digest: error instanceof Error && "digest" in error ? String(error.digest) : undefined,
	});
};
