import { listRoundSummaries } from "@masc-landing/api/round-store";
import { notFound, permanentRedirect } from "next/navigation";

export default async function Page({ params }: { params: Promise<{ roundSlug: string }> }) {
	const { roundSlug } = await params;
	if (!(await listRoundSummaries()).some((round) => round.slug === roundSlug)) notFound();
	permanentRedirect(`/admin/submissions/${roundSlug}`);
}
