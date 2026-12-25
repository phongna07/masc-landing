import { timingSafeEqual } from "node:crypto";
import { env } from "@masc-landing/env/server";
import { runWorker } from "@masc-landing/api/worker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
	const supplied = Buffer.from(request.headers.get("authorization") ?? "");
	const expected = Buffer.from(`Bearer ${env.TICKET_WORKER_SECRET ?? ""}`);
	if (!env.TICKET_WORKER_SECRET || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return new Response(null, { status: 401 });
	const run = await runWorker();
	return Response.json(run, { status: run.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
