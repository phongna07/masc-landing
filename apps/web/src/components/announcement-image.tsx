"use client";

import { useState } from "react";

/** Loads when it is about to be seen, and holds space until then so the posts below move less. */
export default function AnnouncementImage({ src }: { src: string }) {
	const [loading, setLoading] = useState(true);
	const finish = () => setLoading(false);
	// biome-ignore lint/performance/noImgElement: the signed storage address changes on every visit, so optimized copies would never be reused.
	return <img className="announcement-image" src={src} alt="" loading="lazy" decoding="async"
		data-loading={loading ? "" : undefined} onLoad={finish} onError={finish} />;
}
