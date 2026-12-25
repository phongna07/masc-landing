import { Button } from "@masc-landing/ui/components/button";
import { ArrowLeftIcon, ArrowRightIcon } from "lucide-react";

/** Previous and next buttons around the current position. Leave out a handler when there is no such page. */
export default function Pager({ label, position, previousLabel, nextLabel, onPrevious, onNext }: {
	label: string;
	position: string;
	previousLabel: string;
	nextLabel: string;
	onPrevious: (() => void) | false;
	onNext: (() => void) | false;
}) {
	return <nav className="pager" aria-label={label}>
		<Button type="button" variant="outline" disabled={!onPrevious} onClick={onPrevious || undefined}><ArrowLeftIcon aria-hidden="true" />{previousLabel}</Button>
		<span aria-live="polite">{position}</span>
		<Button type="button" variant="outline" disabled={!onNext} onClick={onNext || undefined}>{nextLabel}<ArrowRightIcon aria-hidden="true" /></Button>
	</nav>;
}
