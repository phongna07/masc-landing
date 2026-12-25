import { notFound } from "next/navigation";

/** Shows the site's own "not found" page for addresses that match nothing else. */
export default function MissingPage() {
	notFound();
}
