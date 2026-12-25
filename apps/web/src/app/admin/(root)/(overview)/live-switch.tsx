import { Button } from "@masc-landing/ui/components/button";
import { ConfirmationDialog } from "@masc-landing/ui/components/confirmation-dialog";
import { PowerIcon } from "lucide-react";
import { useTranslations } from "next-intl";

/** A setting participants see at once, so changing it asks first. */
export function LiveSwitch({ checked, name, action, pendingLabel, pending = false, disabled, size, onChange }: {
	checked: boolean;
	/** What the setting belongs to, such as the round. */
	name: string;
	action: string;
	pendingLabel: string;
	pending?: boolean;
	disabled: boolean;
	size?: "sm";
	onChange: (checked: boolean) => void;
}) {
	const t = useTranslations("Admin");
	return <ConfirmationDialog
		trigger={<Button type="button" size={size} variant="outline" role="switch" aria-checked={checked} disabled={disabled}>{pending ? pendingLabel : action}</Button>}
		title={t("overview.confirmTitle", { action })} description={t("overview.confirmDescription", { name })}
		confirmLabel={action} cancelLabel={t("actions.cancel")} icon={<PowerIcon />} onConfirm={() => onChange(!checked)} />;
}
