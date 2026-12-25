import { logInfo } from "@masc-landing/api/log";

const maxReportBytes = 8_192;

/** Only the origin, because full addresses can hold personal data or signed links. */
function origin(value: unknown) {
	if (typeof value !== "string") return "unknown";
	return URL.canParse(value) ? new URL(value).origin : value.slice(0, 30);
}

/** Receives reports from browsers about resources the content policy would block. */
export async function POST(request: Request) {
	const body = await request.text();
	if (body.length <= maxReportBytes) {
		try {
			const report = JSON.parse(body)?.["csp-report"];
			const directive = report?.["effective-directive"] ?? report?.["violated-directive"];
			if (typeof directive === "string") logInfo("csp_violation", { directive: directive.slice(0, 40), blocked: origin(report["blocked-uri"]) });
		} catch { /* Anyone can post here, so ignore anything that is not a report. */ }
	}
	return new Response(null, { status: 204 });
}
