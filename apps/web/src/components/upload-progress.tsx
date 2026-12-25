import { useTranslations } from "next-intl";

/** How much of an upload has been sent, from 0 to 1. */
export default function UploadProgress({ value }: { value: number }) {
	const t = useTranslations("Dashboard.actions");
	const percent = Math.floor(value * 100);
	return <div className="upload-progress">
		<span aria-hidden="true">{t("uploadProgress", { percent })}</span>
		<progress max={100} value={percent} aria-label={t("uploadProgress", { percent })} />
	</div>;
}
