import brandMark from "@/assets/brand-mark.svg";

/** Decorative: the text next to it, or the page title, already names the competition. */
export function BrandLogo({ className }: { className?: string }) {
	// biome-ignore lint/performance/noImgElement: an SVG gains nothing from the image optimizer.
	return <img className={className} src={brandMark.src} alt="" width={547} height={552} />;
}
