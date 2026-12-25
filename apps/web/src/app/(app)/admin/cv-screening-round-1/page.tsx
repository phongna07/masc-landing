import { permanentRedirect } from "next/navigation";

export default function LegacyCvScreeningPage() {
	permanentRedirect("/admin/screening?round=1");
}
