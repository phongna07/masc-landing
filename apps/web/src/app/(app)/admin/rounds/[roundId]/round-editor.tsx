"use client";

import type { AppRouter } from "@masc-landing/api/routers/index";
import {
	admissionFormSchema,
	customFieldTypes,
	fieldRequirements,
	localize,
	MAX_DELIVERABLE_ATTEMPTS,
	MAX_PROOFS_PER_MEMBER,
	submissionFileTypeKeys,
	trackModes,
	type AdmissionForm,
	type CustomField,
	type LocalizedText,
	type TrackMode,
} from "@masc-landing/api/rounds";
import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import { ConfirmationDialog } from "@masc-landing/ui/components/confirmation-dialog";
import { Input } from "@masc-landing/ui/components/input";
import { Label } from "@masc-landing/ui/components/label";
import { Textarea } from "@masc-landing/ui/components/textarea";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { ArrowLeftIcon, PlusIcon, SaveIcon, Trash2Icon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { trpc } from "@/utils/trpc";
import { AdminEmpty, AdminError, AdminHeading, AdminLoading } from "../../admin-state";

type RoundConfig = inferRouterOutputs<AppRouter>["admin"]["roundConfig"]["list"][number];
type Deliverable = RoundConfig["deliverables"][number];
type AdmissionPath = RoundConfig["admissionPaths"][number];

const emptyText = { en: "", vi: "" };

export default function RoundEditor({ roundId }: { roundId: string }) {
	const t = useTranslations("Admin.rounds");
	const tAdmin = useTranslations("Admin");
	const locale = useLocale();
	const router = useRouter();
	const rounds = useQuery(trpc.admin.roundConfig.list.queryOptions());
	const round = rounds.data?.find((candidate) => candidate.id === roundId);
	const refresh = async () => {
		await rounds.refetch();
		router.refresh();
	};

	if (rounds.isPending) return <AdminLoading />;
	if (rounds.isLoadingError) return <AdminError title={tAdmin("errors.loadTitle")} description={t("loadError")} retry={() => rounds.refetch()} retryLabel={tAdmin("actions.retry")} />;
	if (!round) return <AdminEmpty title={t("notFoundTitle")} description={t("notFoundDescription")} />;
	return <>
		<Link className="admin-back-link" href="/admin/rounds"><ArrowLeftIcon />{t("back")}</Link>
		<AdminHeading eyebrow={t("title")} title={localize(round.name, locale)} description={t("editorDescription")}
			badge={t("teamCount", { count: round.entryCount })} />
		{round.entryCount > 0 && <p className="admin-round-builder-note" role="note">{t("liveRoundNote")}</p>}
		<div className="admin-round-builder">
			<GeneralSection round={round} onSaved={refresh} />
			<AdmissionSection round={round} rounds={rounds.data} onSaved={refresh} />
			<DeliverablesSection round={round} onSaved={refresh} />
			<Card className="mail-campaign-form-card"><CardHeader><CardTitle>{t("sections.tracks")}</CardTitle>
				<p>{t("tracksHint")}</p></CardHeader>
				<CardContent><Button variant="outline" nativeButton={false} render={<Link href={"/admin" as Route} />}>{t("openOverview")}</Button></CardContent>
			</Card>
		</div>
	</>;
}

function Section({ title, description, children, onSubmit, saving, saveLabel }: {
	title: string;
	description?: string;
	children: ReactNode;
	onSubmit?: () => void;
	saving?: boolean;
	saveLabel?: string;
}) {
	const t = useTranslations("Admin.rounds");
	const content = <CardContent className="mail-campaign-form">{children}
		{onSubmit && <div className="mail-editor-actions"><Button type="submit" disabled={saving}><SaveIcon />{saving ? t("saving") : saveLabel ?? t("save")}</Button></div>}
	</CardContent>;
	return <Card className="mail-campaign-form-card"><CardHeader><CardTitle>{title}</CardTitle>{description && <p>{description}</p>}</CardHeader>
		{onSubmit ? <form noValidate onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); onSubmit(); }}>{content}</form> : content}
	</Card>;
}

function TextPair({ id, label, value, onChange, multiline = false, maxLength = 160 }: {
	id: string;
	label: string;
	value: LocalizedText;
	onChange: (value: LocalizedText) => void;
	multiline?: boolean;
	maxLength?: number;
}) {
	const t = useTranslations("Admin.rounds");
	const Control = multiline ? Textarea : Input;
	return <div className="mail-audience-grid admin-two-column-grid">
		{(["en", "vi"] as const).map((language) => <div className="mail-form-field" key={language}>
			<Label htmlFor={`${id}-${language}`}>{label} ({t(`languages.${language}`)})</Label>
			<Control id={`${id}-${language}`} value={value[language]} maxLength={maxLength} rows={multiline ? 3 : undefined}
				onChange={(event: { target: { value: string } }) => onChange({ ...value, [language]: event.target.value })} />
		</div>)}
	</div>;
}

/** Keeps unsaved edits when another section is saved, and only resets when this section's own saved values change. */
function useSavedForm<Form>(saved: Form) {
	const [form, setForm] = useState(saved);
	const savedKey = JSON.stringify(saved);
	const [appliedKey, setAppliedKey] = useState(savedKey);
	if (appliedKey !== savedKey) {
		setAppliedKey(savedKey);
		setForm(saved);
	}
	return [form, setForm] as const;
}

function GeneralSection({ round, onSaved }: { round: RoundConfig; onSaved: () => Promise<void> }) {
	const t = useTranslations("Admin.rounds");
	const saved = {
		slug: round.slug,
		name: round.name,
		tagline: round.tagline ?? emptyText,
		description: round.description ?? emptyText,
		eliminationMessage: round.eliminationMessage ?? emptyText,
		teamSizeMin: String(round.teamSizeMin),
		teamSizeMax: String(round.teamSizeMax),
		trackMode: round.trackMode as TrackMode,
		preferenceCount: String(round.preferenceCount),
	};
	const [form, setForm] = useSavedForm(saved);
	const [error, setError] = useState<string | null>(null);
	const update = useMutation(trpc.admin.roundConfig.updateRound.mutationOptions({
		onSuccess: async () => { await onSaved(); toast.success(t("saved")); },
		onError: (cause) => setError(cause.message === "ROUND_SLUG_EXISTS" ? t("errors.slugExists")
			: cause.message === "ROUND_TRACKS_IN_USE" || cause.message === "ROUND_PREFERENCES_IN_USE" ? t("errors.tracksInUse") : t("saveError")),
	}));
	const submit = () => {
		setError(null);
		const slug = form.slug.trim().toLowerCase();
		if (!/^[a-z0-9][a-z0-9.-]{0,63}$/.test(slug)) return setError(t("errors.slug"));
		if (!form.name.en.trim() || !form.name.vi.trim()) return setError(t("errors.name"));
		const teamSizeMin = Number(form.teamSizeMin); const teamSizeMax = Number(form.teamSizeMax);
		if (!Number.isInteger(teamSizeMin) || !Number.isInteger(teamSizeMax) || teamSizeMin < 1 || teamSizeMax > 10 || teamSizeMax < teamSizeMin) {
			return setError(t("errors.teamSize"));
		}
		const preferenceCount = Number(form.preferenceCount);
		if (!Number.isInteger(preferenceCount) || preferenceCount < 1 || preferenceCount > 10) return setError(t("errors.preferenceCount"));
		update.mutate({
			id: round.id, slug, name: { en: form.name.en.trim(), vi: form.name.vi.trim() },
			tagline: form.tagline, description: form.description, eliminationMessage: form.eliminationMessage,
			teamSizeMin, teamSizeMax, trackMode: form.trackMode, preferenceCount,
		});
	};
	return <Section title={t("sections.general")} description={t("sections.generalDescription")} onSubmit={submit} saving={update.isPending}>
		<div className="mail-form-field"><Label htmlFor="round-slug">{t("fields.slug")}</Label>
			<Input id="round-slug" value={form.slug} maxLength={64} onChange={(event) => setForm((current) => ({ ...current, slug: event.target.value }))} />
			<span className="field-hint">{t("fields.slugHint")}</span></div>
		<TextPair id="round-name" label={t("fields.name")} value={form.name} onChange={(name) => setForm((current) => ({ ...current, name }))} />
		<TextPair id="round-tagline" label={t("fields.tagline")} value={form.tagline} onChange={(tagline) => setForm((current) => ({ ...current, tagline }))} />
		<TextPair id="round-description" label={t("fields.hubDescription")} multiline maxLength={600} value={form.description}
			onChange={(description) => setForm((current) => ({ ...current, description }))} />
		<TextPair id="round-elimination" label={t("fields.eliminationMessage")} multiline maxLength={600} value={form.eliminationMessage}
			onChange={(eliminationMessage) => setForm((current) => ({ ...current, eliminationMessage }))} />
		<div className="mail-audience-grid admin-four-column-grid">
			<div className="mail-form-field"><Label htmlFor="round-min">{t("fields.teamSizeMin")}</Label>
				<Input id="round-min" type="number" min={1} max={10} value={form.teamSizeMin} onChange={(event) => setForm((current) => ({ ...current, teamSizeMin: event.target.value }))} /></div>
			<div className="mail-form-field"><Label htmlFor="round-max">{t("fields.teamSizeMax")}</Label>
				<Input id="round-max" type="number" min={1} max={10} value={form.teamSizeMax} onChange={(event) => setForm((current) => ({ ...current, teamSizeMax: event.target.value }))} /></div>
			<div className="mail-form-field"><Label htmlFor="round-track-mode">{t("fields.trackMode")}</Label>
				<select id="round-track-mode" value={form.trackMode} onChange={(event) => setForm((current) => ({ ...current, trackMode: event.target.value as TrackMode }))}>
					{trackModes.map((mode) => <option key={mode} value={mode}>{t(`trackModes.${mode}`)}</option>)}</select></div>
			<div className="mail-form-field"><Label htmlFor="round-preference-count">{t("fields.preferenceCount")}</Label>
				<Input id="round-preference-count" type="number" min={1} max={10} disabled={form.trackMode !== "ranked_preferences"}
					value={form.preferenceCount} onChange={(event) => setForm((current) => ({ ...current, preferenceCount: event.target.value }))} /></div>
		</div>
		<p className="field-hint">{t(`trackModeHints.${form.trackMode}`)}</p>
		{error && <p className="admin-file-error" role="alert">{error}</p>}
	</Section>;
}

function AdmissionSection({ round, rounds, onSaved }: { round: RoundConfig; rounds: RoundConfig[]; onSaved: () => Promise<void> }) {
	const t = useTranslations("Admin.rounds");
	const tAdmin = useTranslations("Admin");
	const locale = useLocale();
	const path = round.registrationPath;
	const [kind, setKind] = useState<"none" | "open_registration" | "application">(path?.kind === "promotion" ? "none" : path?.kind ?? "none");
	const [autoApprove, setAutoApprove] = useState(path?.autoApprove ?? false);
	const [form, setForm] = useState<AdmissionForm>(() => path?.form ?? admissionFormSchema.parse({}));
	const [error, setError] = useState<string | null>(null);
	const [newSource, setNewSource] = useState("");
	useEffect(() => {
		setKind(path?.kind === "promotion" || !path ? "none" : path.kind);
		setAutoApprove(path?.autoApprove ?? false);
		setForm(path?.form ?? admissionFormSchema.parse({}));
	}, [path]);
	const onError = (cause: { message: string }) => toast.error(cause.message === "ADMISSION_PATH_IN_USE" ? t("errors.pathInUse") : t("saveError"));
	const save = useMutation(trpc.admin.roundConfig.saveAdmissionPath.mutationOptions({
		onSuccess: async () => { await onSaved(); toast.success(t("saved")); }, onError,
	}));
	const remove = useMutation(trpc.admin.roundConfig.deleteAdmissionPath.mutationOptions({
		onSuccess: async () => { await onSaved(); toast.success(t("saved")); }, onError,
	}));
	const promotions = round.admissionPaths.filter((candidate) => candidate.kind === "promotion");
	const availableSources = rounds.filter((candidate) => candidate.id !== round.id
		&& !promotions.some((promotion) => promotion.sourceRoundId === candidate.id));
	const roundName = (id: string | null) => localize(rounds.find((candidate) => candidate.id === id)?.name, locale) || id || "";
	const submit = () => {
		setError(null);
		if (kind === "none") {
			if (path) remove.mutate({ id: path.id });
			return;
		}
		const parsed = admissionFormSchema.safeParse(form);
		if (!parsed.success) return setError(t("errors.form"));
		if (parsed.data.proofs.minMembers > round.teamSizeMax) return setError(t("errors.proofMembers"));
		save.mutate({ id: path?.id, roundId: round.id, kind, sourceRoundId: null, autoApprove, form: parsed.data });
	};
	const setFormValue = <Key extends keyof AdmissionForm>(key: Key, value: AdmissionForm[Key]) => setForm((current) => ({ ...current, [key]: value }));
	return <Section title={t("sections.admission")} description={t("sections.admissionDescription")} onSubmit={submit}
		saving={save.isPending || remove.isPending}>
		<div className="mail-form-field"><Label htmlFor="registration-kind">{t("fields.registrationKind")}</Label>
			<select id="registration-kind" value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
				<option value="none">{t("admissionKinds.none")}</option>
				<option value="open_registration">{t("admissionKinds.open_registration")}</option>
				<option value="application">{t("admissionKinds.application")}</option>
			</select>
			<span className="field-hint">{t(`admissionKindHints.${kind}`)}</span></div>
		{kind !== "none" && <>
			<fieldset className="mail-filter-checks"><legend>{t("fields.formOptions")}</legend>
				<Check label={t("fields.autoApprove")} checked={autoApprove} onChange={setAutoApprove} />
				<Check label={t("fields.awarenessSource")} checked={form.awarenessSource} onChange={(value) => setFormValue("awarenessSource", value)} />
				<Check label={t("fields.gmailOnly")} checked={form.gmailOnly} onChange={(value) => setFormValue("gmailOnly", value)} />
				<Check label={t("fields.cv")} checked={form.cv} onChange={(value) => setFormValue("cv", value)} />
				<Check label={t("fields.proofs")} checked={form.proofs.enabled} onChange={(value) => setFormValue("proofs", { ...form.proofs, enabled: value })} />
				<Check label={t("fields.collectPreferences")} checked={form.preferences} disabled={round.trackMode !== "ranked_preferences"}
					onChange={(value) => setFormValue("preferences", value)} />
			</fieldset>
			<div className="mail-audience-grid admin-four-column-grid">
				<div className="mail-form-field"><Label htmlFor="member-phone">{t("fields.memberPhone")}</Label>
					<select id="member-phone" value={form.memberPhone} onChange={(event) => setFormValue("memberPhone", event.target.value as AdmissionForm["memberPhone"])}>
						{fieldRequirements.map((requirement) => <option key={requirement} value={requirement}>{t(`requirements.${requirement}`)}</option>)}</select></div>
				<div className="mail-form-field"><Label htmlFor="member-facebook">{t("fields.memberFacebook")}</Label>
					<select id="member-facebook" value={form.memberFacebook} onChange={(event) => setFormValue("memberFacebook", event.target.value as AdmissionForm["memberFacebook"])}>
						{fieldRequirements.map((requirement) => <option key={requirement} value={requirement}>{t(`requirements.${requirement}`)}</option>)}</select></div>
				<div className="mail-form-field"><Label htmlFor="proofs-max">{t("fields.proofsPerMember")}</Label>
					<Input id="proofs-max" type="number" min={1} max={MAX_PROOFS_PER_MEMBER} disabled={!form.proofs.enabled} value={form.proofs.maxPerMember}
						onChange={(event) => setFormValue("proofs", { ...form.proofs, maxPerMember: Number(event.target.value) })} /></div>
				<div className="mail-form-field"><Label htmlFor="proofs-min">{t("fields.proofMembers")}</Label>
					<Input id="proofs-min" type="number" min={0} max={round.teamSizeMax} disabled={!form.proofs.enabled} value={form.proofs.minMembers}
						onChange={(event) => setFormValue("proofs", { ...form.proofs, minMembers: Number(event.target.value) })} /></div>
			</div>
			<CustomFieldsEditor fields={form.customFields} onChange={(customFields) => setFormValue("customFields", customFields)} />
		</>}
		{error && <p className="admin-file-error" role="alert">{error}</p>}
		<div className="admin-round-builder-subsection">
			<strong>{t("fields.promotionSources")}</strong>
			<p className="field-hint">{t("promotionHint")}</p>
			{promotions.length === 0 ? <p className="field-hint">{t("noPromotions")}</p>
				: <ul className="admin-round-builder-list">{promotions.map((promotion: AdmissionPath) => <li key={promotion.id}>
					<span>{t("promotionFrom", { round: roundName(promotion.sourceRoundId) })}</span>
					<ConfirmationDialog trigger={<Button type="button" size="sm" variant="outline" disabled={remove.isPending}><Trash2Icon />{t("remove")}</Button>}
						title={t("removePromotion.title")} description={t("removePromotion.description", { round: roundName(promotion.sourceRoundId) })}
						confirmLabel={t("remove")} cancelLabel={tAdmin("actions.cancel")} icon={<Trash2Icon />} tone="destructive"
						onConfirm={() => remove.mutate({ id: promotion.id })} />
				</li>)}</ul>}
			{availableSources.length > 0 && <div className="admin-preference-add"><Label htmlFor="new-promotion-source">{t("addPromotion")}</Label>
				<div><select id="new-promotion-source" className="admin-track-select" value={newSource} onChange={(event) => setNewSource(event.target.value)}>
					<option value="">{t("selectRound")}</option>
					{availableSources.map((source) => <option key={source.id} value={source.id}>{localize(source.name, locale)}</option>)}</select>
					<Button type="button" disabled={!newSource || save.isPending} onClick={() => {
						save.mutate({ roundId: round.id, kind: "promotion", sourceRoundId: newSource, autoApprove: true, form: admissionFormSchema.parse({}) },
							{ onSuccess: () => setNewSource("") });
					}}><PlusIcon />{t("add")}</Button></div>
			</div>}
		</div>
	</Section>;
}

function Check({ label, checked, onChange, disabled = false }: { label: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
	return <label><input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />{label}</label>;
}

function CustomFieldsEditor({ fields, onChange }: { fields: CustomField[]; onChange: (fields: CustomField[]) => void }) {
	const t = useTranslations("Admin.rounds");
	const update = (index: number, changes: Partial<CustomField>) =>
		onChange(fields.map((field, fieldIndex) => fieldIndex === index ? { ...field, ...changes } : field));
	const add = () => onChange([...fields, {
		key: `field_${fields.length + 1}`, label: { en: "", vi: "" }, type: "text", scope: "team", required: false, options: [],
	}]);
	return <div className="admin-round-builder-subsection">
		<strong>{t("fields.customFields")}</strong>
		<p className="field-hint">{t("customFieldsHint")}</p>
		{fields.map((field, index) => <div className="admin-round-builder-field" key={index}>
			<div className="mail-audience-grid admin-four-column-grid">
				<div className="mail-form-field"><Label htmlFor={`field-key-${index}`}>{t("fields.fieldKey")}</Label>
					<Input id={`field-key-${index}`} value={field.key} maxLength={40} onChange={(event) => update(index, { key: event.target.value.toLowerCase() })} /></div>
				<div className="mail-form-field"><Label htmlFor={`field-type-${index}`}>{t("fields.fieldType")}</Label>
					<select id={`field-type-${index}`} value={field.type} onChange={(event) => update(index, { type: event.target.value as CustomField["type"] })}>
						{customFieldTypes.map((type) => <option key={type} value={type}>{t(`fieldTypes.${type}`)}</option>)}</select></div>
				<div className="mail-form-field"><Label htmlFor={`field-scope-${index}`}>{t("fields.fieldScope")}</Label>
					<select id={`field-scope-${index}`} value={field.scope} onChange={(event) => update(index, { scope: event.target.value as CustomField["scope"] })}>
						<option value="team">{t("fieldScopes.team")}</option><option value="member">{t("fieldScopes.member")}</option></select></div>
				<fieldset className="mail-filter-checks"><legend>{t("fields.fieldRequired")}</legend>
					<Check label={t("requirements.required")} checked={field.required} onChange={(required) => update(index, { required })} /></fieldset>
			</div>
			<TextPair id={`field-label-${index}`} label={t("fields.fieldLabel")} value={field.label} onChange={(label) => update(index, { label })} />
			{field.type === "select" && <div className="mail-form-field"><Label htmlFor={`field-options-${index}`}>{t("fields.fieldOptions")}</Label>
				<SelectOptionsTextarea id={`field-options-${index}`} options={field.options}
					onChange={(options) => update(index, { options })} />
				<span className="field-hint">{t("fieldOptionsHint")}</span></div>}
			<div><Button type="button" size="sm" variant="outline" onClick={() => onChange(fields.filter((_, fieldIndex) => fieldIndex !== index))}>
				<Trash2Icon />{t("removeField")}</Button></div>
		</div>)}
		<div><Button type="button" variant="outline" onClick={add}><PlusIcon />{t("addField")}</Button></div>
	</div>;
}

function formatOptions(options: CustomField["options"]) {
	return options.map((option) => [option.value, option.label.en, option.label.vi].join(" | ")).join("\n");
}

function SelectOptionsTextarea({ id, options, onChange }: {
	id: string;
	options: CustomField["options"];
	onChange: (options: CustomField["options"]) => void;
}) {
	const [draft, setDraft] = useState(() => formatOptions(options));
	const lastEmitted = useRef(options);
	useEffect(() => {
		if (lastEmitted.current !== options) {
			lastEmitted.current = options;
			setDraft(formatOptions(options));
		}
	}, [options]);
	return <Textarea id={id} rows={4} value={draft} onChange={(event) => {
		const nextDraft = event.target.value;
		setDraft(nextDraft);
		const parsed = nextDraft.split("\n").filter((line) => line.trim()).map((line) => {
			const [value = "", en = "", vi = ""] = line.split("|").map((part) => part.trim());
			return { value, label: { en: en || value, vi: vi || en || value } };
		});
		lastEmitted.current = parsed;
		onChange(parsed);
	}} />;
}

function DeliverablesSection({ round, onSaved }: { round: RoundConfig; onSaved: () => Promise<void> }) {
	const t = useTranslations("Admin.rounds");
	const deliverables = round.deliverables.filter((deliverable) => !deliverable.archivedAt);
	const [adding, setAdding] = useState(false);
	return <Section title={t("sections.deliverables")} description={t("sections.deliverablesDescription")}>
		{deliverables.length === 0 && !adding && <p className="field-hint">{t("noDeliverables")}</p>}
		{deliverables.map((deliverable) => <DeliverableEditor key={deliverable.id} round={round} deliverable={deliverable} onSaved={onSaved} />)}
		{adding ? <DeliverableEditor round={round} onSaved={async () => { setAdding(false); await onSaved(); }} onCancel={() => setAdding(false)} />
			: <div><Button type="button" variant="outline" onClick={() => setAdding(true)}><PlusIcon />{t("addDeliverable")}</Button></div>}
	</Section>;
}

function DeliverableEditor({ round, deliverable, onSaved, onCancel }: {
	round: RoundConfig;
	deliverable?: Deliverable;
	onSaved: () => Promise<void>;
	onCancel?: () => void;
}) {
	const t = useTranslations("Admin.rounds");
	const tAdmin = useTranslations("Admin");
	const saved = {
		name: deliverable?.name ?? { en: "Submission", vi: "Bài nộp" },
		filenameLabel: deliverable?.filenameLabel ?? `${round.name.en} Submission`,
		acceptedFileTypes: deliverable?.acceptedFileTypes ?? ["pdf", "pptx"],
		maxAttempts: String(deliverable?.maxAttempts ?? 5),
		maxFileSizeMiB: deliverable?.maxFileSize ? String(deliverable.maxFileSize / 1024 / 1024) : "",
		requiresTrack: deliverable?.requiresTrack ?? false,
		isOpen: deliverable?.isOpen ?? true,
	};
	const [form, setForm] = useSavedForm(saved);
	const [error, setError] = useState<string | null>(null);
	const save = useMutation(trpc.admin.roundConfig.saveDeliverable.mutationOptions({
		onSuccess: async () => { await onSaved(); toast.success(t("saved")); },
		onError: () => toast.error(t("saveError")),
	}));
	const remove = useMutation(trpc.admin.roundConfig.deleteDeliverable.mutationOptions({
		onSuccess: async ({ archived }) => { await onSaved(); toast.success(t(archived ? "deliverableArchived" : "deleted")); },
		onError: () => toast.error(t("saveError")),
	}));
	const id = deliverable?.id ?? "new";
	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setError(null);
		const maxAttempts = Number(form.maxAttempts);
		const maxFileSizeMiB = form.maxFileSizeMiB.trim() ? Number(form.maxFileSizeMiB) : null;
		if (!form.name.en.trim() || !form.name.vi.trim() || !form.filenameLabel.trim()) return setError(t("errors.name"));
		if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > MAX_DELIVERABLE_ATTEMPTS) return setError(t("errors.attempts"));
		if (maxFileSizeMiB !== null && (!Number.isInteger(maxFileSizeMiB) || maxFileSizeMiB < 1)) return setError(t("errors.fileSize"));
		if (!form.acceptedFileTypes.length) return setError(t("errors.fileTypes"));
		save.mutate({
			id: deliverable?.id, roundId: round.id, name: { en: form.name.en.trim(), vi: form.name.vi.trim() },
			filenameLabel: form.filenameLabel.trim(), acceptedFileTypes: form.acceptedFileTypes, maxAttempts, maxFileSizeMiB,
			requiresTrack: form.requiresTrack, isOpen: form.isOpen,
		});
	};
	return <form className="admin-round-builder-field" noValidate onSubmit={submit}>
		<TextPair id={`deliverable-name-${id}`} label={t("fields.deliverableName")} value={form.name}
			onChange={(name) => setForm((current) => ({ ...current, name }))} />
		<div className="mail-audience-grid">
			<div className="mail-form-field"><Label htmlFor={`deliverable-label-${id}`}>{t("fields.filenameLabel")}</Label>
				<Input id={`deliverable-label-${id}`} value={form.filenameLabel} maxLength={80}
					onChange={(event) => setForm((current) => ({ ...current, filenameLabel: event.target.value }))} /></div>
			<div className="mail-form-field"><Label htmlFor={`deliverable-attempts-${id}`}>{t("fields.maxAttempts")}</Label>
				<Input id={`deliverable-attempts-${id}`} type="number" min={1} max={MAX_DELIVERABLE_ATTEMPTS} value={form.maxAttempts}
					onChange={(event) => setForm((current) => ({ ...current, maxAttempts: event.target.value }))} /></div>
			<div className="mail-form-field"><Label htmlFor={`deliverable-size-${id}`}>{t("fields.maxFileSize")}</Label>
				<Input id={`deliverable-size-${id}`} type="number" min={1} placeholder={t("fields.maxFileSizeDefault")} value={form.maxFileSizeMiB}
					onChange={(event) => setForm((current) => ({ ...current, maxFileSizeMiB: event.target.value }))} /></div>
		</div>
		<fieldset className="mail-filter-checks"><legend>{t("fields.acceptedFileTypes")}</legend>
			{submissionFileTypeKeys.map((type) => <Check key={type} label={type.toUpperCase()} checked={form.acceptedFileTypes.includes(type)}
				onChange={(checked) => setForm((current) => ({
					...current,
					acceptedFileTypes: checked ? [...current.acceptedFileTypes, type] : current.acceptedFileTypes.filter((item) => item !== type),
				}))} />)}
		</fieldset>
		<fieldset className="mail-filter-checks"><legend>{t("fields.deliverableOptions")}</legend>
			<Check label={t("fields.isOpen")} checked={form.isOpen} onChange={(isOpen) => setForm((current) => ({ ...current, isOpen }))} />
			<Check label={t("fields.requiresTrack")} checked={form.requiresTrack} disabled={round.trackMode === "none"}
				onChange={(requiresTrack) => setForm((current) => ({ ...current, requiresTrack }))} />
		</fieldset>
		{error && <p className="admin-file-error" role="alert">{error}</p>}
		<div className="mail-editor-actions">
			<Button type="submit" disabled={save.isPending}><SaveIcon />{save.isPending ? t("saving") : t(deliverable ? "save" : "add")}</Button>
			{onCancel && <Button type="button" variant="outline" onClick={onCancel}>{tAdmin("actions.cancel")}</Button>}
			{deliverable && <ConfirmationDialog trigger={<Button type="button" variant="destructive" disabled={remove.isPending}><Trash2Icon />{t("remove")}</Button>}
				title={t("removeDeliverable.title")} description={t("removeDeliverable.description")}
				confirmLabel={t("remove")} cancelLabel={tAdmin("actions.cancel")} icon={<Trash2Icon />} tone="destructive"
				onConfirm={() => remove.mutate({ id: deliverable.id })} />}
		</div>
	</form>;
}
