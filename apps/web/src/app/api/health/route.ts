import { logError } from "@masc-landing/api/log";
import { getWorkerState } from "@masc-landing/api/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** For uptime monitors: 503 when the background worker has stopped or the database is unreachable. */
export async function GET() {
	let status: Awaited<ReturnType<typeof getWorkerState>> | "unavailable";
	try {
		status = await getWorkerState();
	} catch (error) {
		logError("health_check_failed", error);
		status = "unavailable";
	}
	return Response.json({ status }, { status: status === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
