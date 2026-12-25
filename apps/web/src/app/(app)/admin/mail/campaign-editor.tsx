"use client";

import {
	eliminationFilters,
	inspectMailCampaignTemplate,
	mailCampaignPlaceholders,
	preferenceStatuses,
	registrationStatuses,
	submissionFilters,
	type MailCampaignInput,
} from "@masc-landing/api/mail-campaign-schema";
import type { AdmissionKind } from "@masc-landing/api/rounds";
import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import { Input } from "@masc-landing/ui/components/input";
import { Label } from "@masc-landing/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EyeIcon, SaveIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { useRoundSummaries } from "@/components/rounds-provider";
import { useRoundLabel } from "@/hooks/use-round-label";
import { trpc } from "@/utils/trpc";
import { useAdminRoundOptions } from "../use-round-options";
import RichTextEditor, { richTextHasContent } from "./rich-text-editor";

type CampaignEditorProps = {
	initial: MailCampaignInput;
	campaignId?: string;
	archived?: boolean;
	onDirtyChange?: (dirty: boolean) => void;
};

function toggleValue<T extends string>(values: T[], value: T) {
	return values.includes(value) ? values.length === 1 ? values : values.filter((item) => item !== value) : [...values, value];
}

/** Toggles within a filter where an empty list means "everything available". */
function toggleOptional<T extends string>(values: T[], value: T, available: T[]) {
	const current = values.length ? values : available;
	const next = toggleValue(current, value);
	return available.every((item) => next.includes(item)) ? [] : next;
}

export const emptyMailCampaign: MailCampaignInput = {
	name: "",
	round: "",
	registrationStatuses: [...registrationStatuses],
	eliminationFilter: "any",
	submissionFilter: "any",
	preferenceStatuses: [...preferenceStatuses],
	assignedTrackIds: [],
	admissionKinds: [],
	subjectTemplate: "",
	bodyTemplate: "",
};

export default function CampaignEditor({ initial, campaignId, archived = false, onDirtyChange }: CampaignEditorProps) {
	const t = useTranslations("Admin.mail");
	const roundLabel = useRoundLabel();
	const router = useRouter();
	const queryClient = useQueryClient();
	const [form, setForm] = useState(initial);
	const [saved, setSaved] = useState(initial);
	const [previewTeamId, setPreviewTeamId] = useState<string>();
	const rounds = useRoundSummaries().filter((round) => !round.archivedAt || round.id === form.round);
	const roundOptions = useAdminRoundOptions();
	const roundConfig = roundOptions.data?.find((round) => round.id === form.round);
	const usesTracks = (roundConfig?.trackMode ?? "none") !== "none";
	const availableKinds: AdmissionKind[] = roundConfig ? [
		...(roundConfig.registrationKind ? [roundConfig.registrationKind] : []),
		...(roundConfig.promotionSources.length ? ["promotion" as const] : []),
	] : [];
	const trackOptions = useQuery({ ...trpc.admin.getMailCampaignTrackOptions.queryOptions({ round: form.round }), enabled: !!form.round });
	const trackFilterVisible = usesTracks && form.preferenceStatuses.includes("assigned");
	const visibleTrackOptions = useMemo(() => trackOptions.data?.filter((track) =>
		track.isActive || form.assignedTrackIds.includes(track.id)) ?? [], [form.assignedTrackIds, trackOptions.data]);
	const dirty = useMemo(() => JSON.stringify(form) !== JSON.stringify(saved), [form, saved]);
	const subjectIssues = useMemo(() => inspectMailCampaignTemplate(form.subjectTemplate), [form.subjectTemplate]);
	const bodyIssues = useMemo(() => inspectMailCampaignTemplate(form.bodyTemplate), [form.bodyTemplate]);
	const hasTemplateIssues = subjectIssues.malformed || bodyIssues.malformed
		|| subjectIssues.unknownPlaceholders.length > 0 || bodyIssues.unknownPlaceholders.length > 0
		|| bodyIssues.placeholdersInTags.length > 0;
	const previewReady = !!(form.name.trim() && form.subjectTemplate.trim() && richTextHasContent(form.bodyTemplate) && !hasTemplateIssues);
	useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
	useEffect(() => {
		if (form.round || !rounds[0]) return;
		setForm((current) => ({ ...current, round: rounds[0]!.id }));
		setSaved((current) => current.round ? current : { ...current, round: rounds[0]!.id });
	}, [form.round, rounds]);

	const preview = useMutation(trpc.admin.previewMailCampaign.mutationOptions());
	const previewCampaign = preview.mutate;
	useEffect(() => {
		if (!previewReady || !form.round || !form.registrationStatuses.length || !form.preferenceStatuses.length) return;
		const timer = window.setTimeout(() => previewCampaign({ campaign: form, teamId: previewTeamId }), 450);
		return () => window.clearTimeout(timer);
	}, [form, previewTeamId, previewCampaign, previewReady]);

	const create = useMutation(trpc.admin.createMailCampaign.mutationOptions({
		onSuccess: ({ id }) => {
			toast.success(t("saveSuccess"));
			router.push(`/admin/mail/${id}`);
		},
		onError: () => toast.error(t("saveError")),
	}));
	const update = useMutation(trpc.admin.updateMailCampaign.mutationOptions({
		onSuccess: async () => {
			setSaved(form);
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: trpc.admin.getMailCampaign.queryKey({ campaignId: campaignId! }) }),
				queryClient.invalidateQueries({ queryKey: trpc.admin.listMailCampaigns.queryKey({ archived: false }) }),
			]);
			toast.success(t("saveSuccess"));
		},
		onError: () => toast.error(t("saveError")),
	}));
	const save = () => {
		if (campaignId) update.mutate({ campaignId, ...form });
		else create.mutate(form);
	};
	const pending = create.isPending || update.isPending;
	const canSave = !!(!archived && dirty && form.name.trim() && form.subjectTemplate.trim() && richTextHasContent(form.bodyTemplate)
		&& !hasTemplateIssues && !!form.round && form.registrationStatuses.length > 0 && form.preferenceStatuses.length > 0);
	const templateWarning = (issues: ReturnType<typeof inspectMailCampaignTemplate>, checkTagPlacement = false) => {
		if (issues.unknownPlaceholders.length) {
			return t("placeholders.invalidVariables", {
				variables: issues.unknownPlaceholders.map((placeholder) => `{{${placeholder}}}`).join(", "),
			});
		}
		if (checkTagPlacement && issues.placeholdersInTags.length) {
			return t("placeholders.variablesInLinks", {
				variables: issues.placeholdersInTags.map((placeholder) => `{{${placeholder}}}`).join(", "),
			});
		}
		return issues.malformed ? t("placeholders.malformedVariable") : null;
	};
	const subjectWarning = templateWarning(subjectIssues);
	const bodyWarning = templateWarning(bodyIssues, true);

	return <div className="mail-campaign-editor">
		<Card className="mail-campaign-form-card"><CardHeader><CardTitle>{t("editor.title")}</CardTitle></CardHeader>
			<CardContent className="mail-campaign-form">
				<div className="mail-form-field"><Label htmlFor="campaign-name">{t("fields.name")}</Label>
					<Input id="campaign-name" value={form.name} maxLength={160} disabled={archived}
						onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></div>
				<div className="mail-audience-grid">
					<div className="mail-form-field"><Label htmlFor="campaign-round">{t("fields.round")}</Label>
						<select id="campaign-round" value={form.round} disabled={archived}
							onChange={(event) => setForm((current) => ({ ...current, round: event.target.value, assignedTrackIds: [], admissionKinds: [] }))}>
							{rounds.map((round) => <option key={round.id} value={round.id}>{roundLabel(round.id)}</option>)}</select></div>
					<div className="mail-form-field"><Label htmlFor="elimination-filter">{t("fields.elimination")}</Label>
						<select id="elimination-filter" value={form.eliminationFilter} disabled={archived}
							onChange={(event) => setForm((current) => ({ ...current, eliminationFilter: event.target.value as MailCampaignInput["eliminationFilter"] }))}>
							{eliminationFilters.map((filter) => <option key={filter} value={filter}>{t(`audience.elimination.${filter}`)}</option>)}</select></div>
					<div className="mail-form-field"><Label htmlFor="submission-filter">{t("fields.submission")}</Label>
						<select id="submission-filter" value={form.submissionFilter} disabled={archived}
							onChange={(event) => setForm((current) => ({ ...current, submissionFilter: event.target.value as MailCampaignInput["submissionFilter"] }))}>
							{submissionFilters.map((filter) => <option key={filter} value={filter}>{t(`audience.submission.${filter}`)}</option>)}</select></div>
				</div>
				<FilterChecks label={t("fields.registrationStatuses")} disabled={archived}
					options={registrationStatuses.map((status) => ({ value: status, label: t(`audience.registration.${status}`) }))}
					values={form.registrationStatuses} onToggle={(value) => setForm((current) => ({
						...current, registrationStatuses: toggleValue(current.registrationStatuses, value),
					}))} />
				{(usesTracks || availableKinds.length > 1) && <div className="mail-round-one-filters">
					{availableKinds.length > 1 && <FilterChecks label={t("fields.admissionMethods")} disabled={archived}
						options={availableKinds.map((kind) => ({ value: kind, label: t(`audience.admission.${kind}`) }))}
						values={form.admissionKinds.length ? form.admissionKinds : availableKinds} onToggle={(value) => setForm((current) => ({
							...current, admissionKinds: toggleOptional(current.admissionKinds, value, availableKinds),
						}))} />}
					{usesTracks && <FilterChecks label={t("fields.preferenceStatuses")} disabled={archived}
						options={preferenceStatuses.map((status) => ({ value: status, label: t(`audience.preference.${status}`) }))}
						values={form.preferenceStatuses} onToggle={(value) => setForm((current) => ({
							...current, preferenceStatuses: toggleValue(current.preferenceStatuses, value),
						}))} />}
					{trackFilterVisible && visibleTrackOptions.length > 0 && <FilterChecks label={t("fields.assignedTracks")} disabled={archived || trackOptions.isPending}
						options={visibleTrackOptions.map((track) => ({
							value: track.id,
							label: track.isActive ? track.name : t("audience.inactiveTrack", { track: track.name }),
							disabled: !track.isActive && !form.assignedTrackIds.includes(track.id),
						}))}
						values={form.assignedTrackIds.length ? form.assignedTrackIds : visibleTrackOptions.map((track) => track.id)}
						onToggle={(value) => setForm((current) => ({
							...current, assignedTrackIds: toggleOptional(current.assignedTrackIds, value, visibleTrackOptions.map((track) => track.id)),
						}))} />}
				</div>}
				<div className="mail-match-count" aria-live="polite">
					<strong>{previewReady && preview.data ? t("audience.matches", { count: preview.data.matchCount }) : t("audience.matchesUnknown")}</strong>
					{preview.isError && <span>{t("preview.invalid")}</span>}
				</div>
				<div className="mail-form-field"><Label htmlFor="campaign-subject">{t("fields.subject")}</Label>
					<Input id="campaign-subject" value={form.subjectTemplate} maxLength={250} disabled={archived}
						aria-invalid={!!subjectWarning} aria-describedby={subjectWarning ? "campaign-subject-warning" : undefined}
						onChange={(event) => setForm((current) => ({ ...current, subjectTemplate: event.target.value }))} /></div>
				{subjectWarning && <p id="campaign-subject-warning" className="form-error" role="alert">{subjectWarning}</p>}
				<div className="mail-form-field"><Label htmlFor="campaign-body">{t("fields.body")}</Label>
					<RichTextEditor id="campaign-body" ariaLabel={t("fields.body")} value={form.bodyTemplate} maxLength={20_000} disabled={archived}
						ariaInvalid={!!bodyWarning} ariaDescribedBy={bodyWarning ? "campaign-body-warning" : undefined}
						labels={{
							toolbar: t("richText.toolbar"),
							bold: t("richText.bold"), italic: t("richText.italic"), underline: t("richText.underline"),
							unorderedList: t("richText.unorderedList"), orderedList: t("richText.orderedList"),
							link: t("richText.link"), linkTitle: t("richText.linkTitle"), linkDescription: t("richText.linkDescription"),
							linkUrl: t("richText.linkUrl"), linkPlaceholder: t("richText.linkPlaceholder"), linkInvalid: t("richText.linkInvalid"),
							linkApply: t("richText.linkApply"), linkRemove: t("richText.linkRemove"), cancel: t("cancel"),
						}}
						onChange={(bodyTemplate) => setForm((current) => ({ ...current, bodyTemplate }))} /></div>
				{bodyWarning && <p id="campaign-body-warning" className="form-error" role="alert">{bodyWarning}</p>}
				<div className="mail-placeholder-help"><strong>{t("placeholders.title")}</strong><p>{t("placeholders.description")}</p>
					<div>{mailCampaignPlaceholders.map((placeholder) => <code key={placeholder}>{`{{${placeholder}}}`}</code>)}</div>
					<p>{t("placeholders.optional")}</p></div>
				<div className="mail-editor-actions"><Button type="button" disabled={!canSave || pending} onClick={save}>
					<SaveIcon />{pending ? t("saving") : t(campaignId ? "saveChanges" : "create")}</Button>
					{dirty && campaignId && <span>{t("unsaved")}</span>}</div>
			</CardContent></Card>
		<Card className="mail-campaign-preview-card"><CardHeader><CardTitle><EyeIcon />{t("preview.title")}</CardTitle></CardHeader>
			<CardContent>{previewReady && preview.data?.teams.length ? <>
				<Label htmlFor="preview-team">{t("preview.team")}</Label>
				<select id="preview-team" value={preview.data.preview?.teamId ?? ""}
					onChange={(event) => setPreviewTeamId(event.target.value)}>
					{preview.data.teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select>
				{preview.data.preview && <div className="mail-preview-content">
					<dl><div><dt>{t("fields.to")}</dt><dd>{preview.data.preview.toAddress}</dd></div>
						<div><dt>{t("fields.cc")}</dt><dd>{preview.data.preview.cc.join(", ") || "—"}</dd></div>
						<div><dt>{t("fields.subject")}</dt><dd>{preview.data.preview.subject}</dd></div></dl>
					<iframe sandbox="" srcDoc={preview.data.preview.html} title={t("preview.frameTitle", { team: preview.data.preview.teamName })} />
				</div>}
			</> : <p className="mail-preview-empty">{preview.isPending ? t("preview.loading") : t("preview.empty")}</p>}</CardContent></Card>
	</div>;
}

function FilterChecks<T extends string>({ label, options, values, onToggle, disabled }: {
	label: string;
	options: { value: T; label: string; disabled?: boolean }[];
	values: T[];
	onToggle: (value: T) => void;
	disabled: boolean;
}) {
	return <fieldset className="mail-filter-checks" disabled={disabled}><legend>{label}</legend>
		{options.map((option) => <label key={option.value}><input type="checkbox" checked={values.includes(option.value)} disabled={option.disabled}
			onChange={() => onToggle(option.value)} />{option.label}</label>)}</fieldset>;
}
