import RoundEditor from "./round-editor";

export default async function Page({ params }: { params: Promise<{ roundId: string }> }) {
	const { roundId } = await params;
	return <RoundEditor roundId={decodeURIComponent(roundId)} />;
}
