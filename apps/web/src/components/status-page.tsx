import { BrandLogo } from "@/components/hero-brand-logo";

export default function StatusPage({ code, title, description, children }: {
	code?: string; title: string; description: string; children: React.ReactNode;
}) {
	return <main className="status-page" id="main-content">
		<BrandLogo className="brand-logo" />
		{code && <p className="dashboard-eyebrow">{code}</p>}
		<h1>{title}</h1>
		<p>{description}</p>
		<div className="status-page-actions">{children}</div>
	</main>;
}
