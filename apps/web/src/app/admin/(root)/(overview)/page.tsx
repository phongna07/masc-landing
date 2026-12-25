"use client";

import type { RoundFlag } from "@masc-landing/api/rounds";
import type { UploadLimitKind } from "@masc-landing/api/upload-limits";
import { MAX_UPLOAD_LIMIT_BYTES, MEBIBYTE } from "@masc-landing/api/upload-limit-validation";
import { MAX_PROBLEM_STATEMENT_FILE_SIZE } from "@masc-landing/api/round-one-problem-statements";
import { Button } from "@masc-landing/ui/components/button";
import { Accordion, AccordionHeader, AccordionItem, AccordionPanel, AccordionTrigger } from "@masc-landing/ui/components/accordion";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import { ConfirmationDialog } from "@masc-landing/ui/components/confirmation-dialog";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@masc-landing/ui/components/dialog";
import { Input } from "@masc-landing/ui/components/input";
import { Label } from "@masc-landing/ui/components/label";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, DownloadIcon, FileTextIcon, PencilIcon, PlusIcon, Trash2Icon, UploadIcon } from "lucide-react";
import { localize } from "@masc-landing/api/rounds";

import FileInput from "@/components/file-input";
import { useRoundLabel } from "@/hooks/use-round-label";
import { trpc } from "@/utils/trpc";

import { AdminEmpty, AdminError, AdminHeading, AdminLoading } from "../../admin-state";
import RichTextEditor from "../../mail/rich-text-editor";
import type { AdminRound } from "../../use-round-options";
import CountdownSettingsSection from "./countdown-settings-section";
import RoundProblemStatementsSection from "./round-problem-statements-section";

const MAX_UPLOAD_LIMIT_MIB = MAX_UPLOAD_LIMIT_BYTES / MEBIBYTE;

type FlagCopy = {
	description: string;
	on: string;
	off: string;
	turnOn: string;
	turnOff: string;
	invert?: boolean;
};

export default function AdminPage() {
	const t = useTranslations("Admin");
	const rounds = useQuery(trpc.admin.listRounds.queryOptions());
	const uploadLimits = useQuery(trpc.admin.getUploadLimits.queryOptions());
	const roundList = rounds.data ?? [];
	const roundsState = rounds.isPending ? <AdminLoading /> : rounds.isLoadingError
		? <AdminError title={t("errors.loadTitle")} description={t("overview.loadError")} retry={() => rounds.refetch()} retryLabel={t("actions.retry")} />
		: roundList.length === 0 ? <AdminEmpty title={t("rounds.emptyTitle")} description={t("rounds.emptyDescription")} /> : null;
	const refresh = () => rounds.refetch();

	return <>
		<AdminHeading eyebrow={t("eyebrow")} title={t("overview.title")} description={t("overview.description")} />
		<Accordion className="admin-settings-accordion" multiple>
			<SettingsGroup value="participation" title={t("overview.groups.participation.title")}
				description={t("overview.groups.participation.description")}>
				<section className="admin-setting-section" aria-labelledby="admission-settings-title">
					<div className="admin-setting-section-heading"><h3 id="admission-settings-title">{t("overview.admissionSectionTitle")}</h3>
						<p>{t("overview.admissionSectionDescription")}</p></div>
					{roundsState ?? <RoundFlagCards rounds={roundList.filter((round) => round.registrationKind !== null)} flag="admissionOpen"
						onChanged={refresh} copy={(roundLabel) => ({
							description: t("overview.admissionRoundDescription", { roundLabel }),
							on: t("overview.open"), off: t("overview.closed"),
							turnOn: t("overview.openAdmission"), turnOff: t("overview.closeAdmission"),
						})} />}
				</section>
				<section className="admin-setting-section" aria-labelledby="submission-settings-title">
					<div className="admin-setting-section-heading">
						<h3 id="submission-settings-title">{t("overview.submissionSectionTitle")}</h3>
						<p>{t("overview.submissionSectionDescription")}</p>
					</div>
					{roundsState ?? <div className="admin-round-settings">{roundList.map((round) =>
						<SubmissionSettingCard key={round.id} round={round} onChanged={refresh} />)}</div>}
				</section>
				<section className="admin-setting-section" aria-labelledby="upload-limit-settings-title">
					<div className="admin-setting-section-heading"><h3 id="upload-limit-settings-title">{t("overview.uploadLimits.title")}</h3>
						<p>{t("overview.uploadLimits.description")}</p></div>
					{uploadLimits.isPending ? <AdminLoading /> : uploadLimits.isLoadingError ?
						<AdminError title={t("errors.loadTitle")} description={t("overview.uploadLimits.loadError")}
							retry={() => uploadLimits.refetch()} retryLabel={t("actions.retry")} /> :
						<div className="admin-upload-limit-settings">
							{(["participantCv", "roundSubmission"] as const).map((kind) =>
								<UploadLimitCard key={kind} kind={kind} maxFileSize={uploadLimits.data[kind]}
									onSaved={() => uploadLimits.refetch()} />)}
						</div>}
				</section>
			</SettingsGroup>
			<SettingsGroup value="content" title={t("overview.groups.content.title")}
				description={t("overview.groups.content.description")}>
				{roundsState ?? <>
					{roundList.filter((round) => round.trackMode !== "none").map((round) => <TrackSettingsSection key={round.id} round={round} />)}
					<RoundProblemStatementsSection rounds={roundList} onPublicationChanged={refresh} />
				</>}
			</SettingsGroup>
			<SettingsGroup value="display" title={t("overview.groups.display.title")}
				description={t("overview.groups.display.description")}>
				<section className="admin-setting-section" aria-labelledby="dashboard-visibility-settings-title">
					<div className="admin-setting-section-heading"><h3 id="dashboard-visibility-settings-title">{t("overview.visibilitySectionTitle")}</h3>
						<p>{t("overview.visibilitySectionDescription")}</p></div>
					{roundsState ?? <RoundFlagCards rounds={roundList} flag="dashboardVisible" onChanged={refresh} copy={(roundLabel) => ({
						description: t("overview.visibilityRoundDescription", { roundLabel }),
						on: t("overview.visible"), off: t("overview.hidden"),
						turnOn: t("overview.showAction"), turnOff: t("overview.hideAction"),
					})} />}
				</section>
				<section className="admin-setting-section" aria-labelledby="round-end-settings-title">
					<div className="admin-setting-section-heading"><h3 id="round-end-settings-title">{t("overview.roundEndSectionTitle")}</h3>
						<p>{t("overview.roundEndSectionDescription")}</p></div>
					{roundsState ?? <RoundFlagCards rounds={roundList} flag="isEnded" onChanged={refresh} copy={(roundLabel) => ({
						description: t("overview.roundEndRoundDescription", { roundLabel }),
						on: t("overview.ended"), off: t("overview.notEnded"),
						turnOn: t("overview.markEnded"), turnOff: t("overview.markNotEnded"), invert: true,
					})} />}
				</section>
				<CountdownSettingsSection />
			</SettingsGroup>
		</Accordion>
	</>;
}

function useRoundFlagMutation(onChanged: () => Promise<unknown>) {
	const t = useTranslations("Admin");
	return useMutation(trpc.admin.setRoundFlag.mutationOptions({
		onSuccess: async () => { await onChanged(); toast.success(t("overview.success")); },
		onError: () => toast.error(t("overview.error")),
	}));
}

/** One switch card per round for a boolean round flag. */
function RoundFlagCards({ rounds, flag, copy, onChanged }: {
	rounds: AdminRound[];
	flag: RoundFlag;
	copy: (roundLabel: string) => FlagCopy;
	onChanged: () => Promise<unknown>;
}) {
	const t = useTranslations("Admin");
	const roundLabel = useRoundLabel();
	const update = useRoundFlagMutation(onChanged);
	if (rounds.length === 0) return <p className="field-hint">{t("overview.noApplicableRounds")}</p>;
	return <div className="admin-round-settings">{rounds.map((round) => {
		const label = roundLabel(round.id);
		const text = copy(label);
		const value = round[flag];
		const isUpdating = update.isPending && update.variables?.round === round.id && update.variables.flag === flag;
		const positive = text.invert ? !value : value;
		return <Card className="admin-round-setting" key={round.id}>
			<CardHeader><div><CardTitle>{t("overview.roundTitle", { roundLabel: label })}</CardTitle><p>{text.description}</p></div>
				<span className={positive ? "is-open" : "is-closed"}>{value ? text.on : text.off}</span></CardHeader>
			<CardContent><Button variant={value ? "default" : "outline"} role="switch" aria-checked={value}
				disabled={update.isPending} onClick={() => update.mutate({ round: round.id, flag, value: !value })}
			>{isUpdating ? t("overview.updating") : value ? text.turnOff : text.turnOn}</Button></CardContent>
		</Card>;
	})}</div>;
}

function SubmissionSettingCard({ round, onChanged }: { round: AdminRound; onChanged: () => Promise<unknown> }) {
	const t = useTranslations("Admin");
	const locale = useLocale();
	const displayRound = useRoundLabel()(round.id);
	const update = useRoundFlagMutation(onChanged);
	const updateDeliverable = useMutation(trpc.admin.setDeliverableOpen.mutationOptions({
		onSuccess: async () => { await onChanged(); toast.success(t("overview.success")); },
		onError: () => toast.error(t("overview.error")),
	}));
	const updateTrack = useMutation(trpc.admin.updateTrack.mutationOptions({
		onSuccess: async () => { await onChanged(); toast.success(t("overview.trackSubmissions.success")); },
		onError: () => toast.error(t("overview.trackSubmissions.error")),
	}));
	const isOpen = round.submissionOpen;
	const deliverables = round.deliverables.filter((deliverable) => !deliverable.archivedAt);
	const needsTracks = deliverables.some((deliverable) => deliverable.requiresTrack);
	return <Card className={`admin-round-setting${needsTracks || deliverables.length > 1 ? " admin-round-one-submission-setting" : ""}`}>
		<CardHeader><div><CardTitle>{t("overview.roundTitle", { roundLabel: displayRound })}</CardTitle><p>{t("overview.roundDescription", { roundLabel: displayRound })}</p></div>
			<span className={isOpen ? "is-open" : "is-closed"}>{t(isOpen ? "overview.open" : "overview.closed")}</span>
		</CardHeader>
		<CardContent className={needsTracks || deliverables.length > 1 ? "admin-round-one-submission-content" : undefined}>
			<Button variant={isOpen ? "default" : "outline"} role="switch" aria-checked={isOpen}
				disabled={update.isPending} onClick={() => update.mutate({ round: round.id, flag: "submissionOpen", value: !isOpen })}
			>{update.isPending ? t("overview.updating") : t(isOpen ? "overview.closeAction" : "overview.openAction")}</Button>
			{deliverables.length > 1 && <div className="admin-track-submission-settings">
				<div className="admin-track-submission-heading"><strong>{t("overview.deliverables.title")}</strong>
					<p>{t("overview.deliverables.description")}</p></div>
				<div className="admin-track-submission-list">{deliverables.map((deliverable) => <div className="admin-track-submission-row" key={deliverable.id}>
					<div><strong>{localize(deliverable.name, locale)}</strong><span>{deliverable.acceptedFileTypes.join(", ").toUpperCase()}</span></div>
					<span className={deliverable.isOpen ? "is-open" : "is-closed"}>{t(deliverable.isOpen ? "overview.open" : "overview.closed")}</span>
					<Button type="button" size="sm" variant={deliverable.isOpen ? "default" : "outline"} role="switch" aria-checked={deliverable.isOpen}
						disabled={updateDeliverable.isPending} onClick={() => updateDeliverable.mutate({ deliverableId: deliverable.id, isOpen: !deliverable.isOpen })}>
						{t(deliverable.isOpen ? "overview.closeAction" : "overview.openAction")}</Button>
				</div>)}</div>
			</div>}
			{needsTracks && <div className="admin-track-submission-settings">
				<div className="admin-track-submission-heading"><strong>{t("overview.trackSubmissions.title")}</strong>
					<p>{t("overview.trackSubmissions.description")}</p></div>
				{!isOpen && <p className="admin-track-submission-master-note">{t("overview.trackSubmissions.masterClosed")}</p>}
				<div className="admin-track-submission-list">
					{round.tracks.map((track) => {
						const isTrackUpdating = updateTrack.isPending && updateTrack.variables?.id === track.id;
						return <div className="admin-track-submission-row" key={track.id}>
							<div><strong>{track.name}</strong><span>{t(track.isActive
								? "overview.trackSubmissions.active" : "overview.trackSubmissions.inactive")}</span></div>
							<span className={track.submissionOpen ? "is-open" : "is-closed"}>{t(track.submissionOpen
								? "overview.trackSubmissions.configuredOpen" : "overview.trackSubmissions.configuredClosed")}</span>
							<Button type="button" size="sm" variant={track.submissionOpen ? "default" : "outline"}
								role="switch" aria-checked={track.submissionOpen} disabled={updateTrack.isPending}
								onClick={() => updateTrack.mutate({ id: track.id, submissionOpen: !track.submissionOpen })}>
								{isTrackUpdating ? t("overview.updating") : t(track.submissionOpen
									? "overview.trackSubmissions.closeAction" : "overview.trackSubmissions.openAction")}
							</Button>
						</div>;
					})}
				</div>
			</div>}
		</CardContent>
	</Card>;
}

function SettingsGroup({ value, title, description, children }: {
	value: string;
	title: string;
	description: string;
	children: ReactNode;
}) {
	return <AccordionItem className="admin-settings-group" value={value}>
		<AccordionHeader className="admin-settings-group-heading" render={<h2 />}>
			<AccordionTrigger className="admin-settings-group-trigger">
				<span className="admin-settings-group-copy">
					<span className="admin-settings-group-title">{title}</span>
					<span className="admin-settings-group-description">{description}</span>
				</span>
				<ChevronDownIcon aria-hidden="true" />
			</AccordionTrigger>
		</AccordionHeader>
		<AccordionPanel className="admin-settings-group-panel" keepMounted>
			<div className="admin-settings-group-content">{children}</div>
		</AccordionPanel>
	</AccordionItem>;
}

function TrackSettingsSection({ round }: { round: AdminRound }) {
	const t = useTranslations("Admin");
	const roundLabel = useRoundLabel()(round.id);
	const tracks = useQuery(trpc.admin.listTracks.queryOptions({ round: round.id }));
	const documents = useQuery(trpc.roundProblemStatement.adminList.queryOptions({ round: round.id }));
	const [newName, setNewName] = useState("");
	const refresh = async () => { await Promise.all([tracks.refetch(), documents.refetch()]); };
	const create = useMutation(trpc.admin.createTrack.mutationOptions({
		onSuccess: async () => { setNewName(""); await refresh(); toast.success(t("overview.preferences.success")); },
		onError: () => toast.error(t("overview.preferences.error")),
	}));
	const update = useMutation(trpc.admin.updateTrack.mutationOptions({
		onSuccess: async () => { await refresh(); toast.success(t("overview.preferences.success")); },
		onError: (error) => toast.error(error.message === "NOT_ENOUGH_ACTIVE_TRACKS"
			? t("overview.preferences.minimumActive", { count: round.preferenceCount }) : t("overview.preferences.error")),
	}));
	const reorder = useMutation(trpc.admin.reorderTracks.mutationOptions({
		onSuccess: async () => { await refresh(); toast.success(t("overview.preferences.success")); },
		onError: () => toast.error(t("overview.preferences.error")),
	}));
	const move = (index: number, direction: -1 | 1) => {
		if (!tracks.data) return;
		const target = index + direction;
		if (target < 0 || target >= tracks.data.length) return;
		const orderedIds = tracks.data.map((track) => track.id);
		[orderedIds[index], orderedIds[target]] = [orderedIds[target]!, orderedIds[index]!];
		reorder.mutate({ round: round.id, orderedIds });
	};
	const add = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const name = newName.trim();
		if (name) create.mutate({ round: round.id, name });
	};
	const statementFor = (trackId: string) => documents.data?.tracks.find((track) => track.id === trackId)?.document ?? null;
	return <section className="admin-setting-section" aria-labelledby={`track-settings-${round.id}`}>
		<div className="admin-setting-section-heading"><h3 id={`track-settings-${round.id}`}>{t("overview.preferences.title", { roundLabel })}</h3>
			<p>{t("overview.preferences.description", { roundLabel })}</p></div>
		{tracks.isPending ? <AdminLoading /> : tracks.isLoadingError ? <AdminError title={t("errors.loadTitle")}
			description={t("overview.preferences.loadError")} retry={() => tracks.refetch()} retryLabel={t("actions.retry")} /> : <>
			<div className="admin-preference-settings">{tracks.data.map((track, index) => <PreferenceSettingRow key={track.id}
				round={round.id} setting={{ ...track, problemStatement: statementFor(track.id) }} disabled={update.isPending || reorder.isPending}
				onChanged={refresh}
				onSave={(name) => update.mutate({ id: track.id, name })}
				onSaveDescription={(description) => update.mutateAsync({ id: track.id, description })}
				onToggle={() => update.mutate({ id: track.id, isActive: !track.isActive })}
				onMoveUp={() => move(index, -1)} onMoveDown={() => move(index, 1)}
				first={index === 0} last={index === tracks.data.length - 1} />)}</div>
			<form className="admin-preference-add" onSubmit={add}><Label htmlFor={`new-track-${round.id}`}>{t("overview.preferences.newLabel")}</Label>
				<div><Input id={`new-track-${round.id}`} value={newName} maxLength={160} onChange={(event) => setNewName(event.target.value)}
					placeholder={t("overview.preferences.newPlaceholder")} />
					<Button type="submit" disabled={!newName.trim() || create.isPending}><PlusIcon />{t("overview.preferences.add")}</Button></div>
			</form>
		</>}
	</section>;
}

function PreferenceSettingRow({ round, setting, disabled, onChanged, onSave, onSaveDescription, onToggle, onMoveUp, onMoveDown, first, last }: {
	round: string;
	setting: {
		id: string;
		name: string;
		description: string | null;
		isActive: boolean;
		problemStatement: { originalFilename: string; fileSize: number } | null;
	};
	disabled: boolean;
	onChanged: () => Promise<unknown>;
	onSave: (name: string) => void;
	onSaveDescription: (description: string) => Promise<unknown>;
	onToggle: () => void;
	onMoveUp: () => void;
	onMoveDown: () => void;
	first: boolean;
	last: boolean;
}) {
	const t = useTranslations("Admin");
	const [name, setName] = useState(setting.name);
	const [file, setFile] = useState<File | null>(null);
	const [fileError, setFileError] = useState<string | null>(null);
	const [isUploading, setIsUploading] = useState(false);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const createUploadUrl = useMutation(trpc.roundProblemStatement.createUploadUrl.mutationOptions());
	const replace = useMutation(trpc.roundProblemStatement.replace.mutationOptions());
	const download = useMutation(trpc.roundProblemStatement.createAdminDownloadUrl.mutationOptions({
		onSuccess: ({ downloadUrl }) => window.location.assign(downloadUrl),
		onError: () => toast.error(t("overview.preferences.problemStatement.downloadError")),
	}));
	const remove = useMutation(trpc.roundProblemStatement.remove.mutationOptions({
		onSuccess: async () => {
			await onChanged();
			toast.success(t("overview.preferences.problemStatement.deleteSuccess"));
		},
		onError: () => toast.error(t("overview.preferences.problemStatement.deleteError")),
	}));
	useEffect(() => setName(setting.name), [setting.name]);
	const rowDisabled = disabled || isUploading || remove.isPending;
	const inputId = `problem-statement-${setting.id}`;
	const upload = async () => {
		setFileError(null);
		if (!file) return setFileError(t("overview.preferences.problemStatement.validation.required"));
		if (!file.name.toLowerCase().endsWith(".pdf")) {
			return setFileError(t("overview.preferences.problemStatement.validation.type"));
		}
		if (file.size <= 0) return setFileError(t("overview.preferences.problemStatement.validation.empty"));
		if (file.size > MAX_PROBLEM_STATEMENT_FILE_SIZE) {
			return setFileError(t("overview.preferences.problemStatement.validation.size"));
		}
		const metadata = {
			round,
			trackId: setting.id,
			filename: file.name,
			mimeType: "application/pdf" as const,
			fileSize: file.size,
		};
		setIsUploading(true);
		try {
			const signed = await createUploadUrl.mutateAsync(metadata);
			const response = await fetch(signed.uploadUrl, {
				method: "PUT",
				body: file,
				headers: { "Content-Type": "application/pdf" },
			});
			if (!response.ok) throw new Error("UPLOAD_FAILED");
			await replace.mutateAsync({ ...metadata, uploadId: signed.uploadId });
			setFile(null);
			if (fileInputRef.current) fileInputRef.current.value = "";
			await onChanged();
			toast.success(t("overview.preferences.problemStatement.uploadSuccess"));
		} catch {
			setFileError(t("overview.preferences.problemStatement.uploadError"));
		} finally {
			setIsUploading(false);
		}
	};
	return <div className="admin-preference-setting-row">
		<form className="admin-preference-setting-main" onSubmit={(event) => {
			event.preventDefault(); const value = name.trim(); if (value && value !== setting.name) onSave(value);
		}}>
			<div className="admin-preference-order-actions">
				<Button type="button" size="icon-sm" variant="outline" aria-label={t("overview.preferences.moveUp")}
					disabled={rowDisabled || first} onClick={onMoveUp}><ArrowUpIcon /></Button>
				<Button type="button" size="icon-sm" variant="outline" aria-label={t("overview.preferences.moveDown")}
					disabled={rowDisabled || last} onClick={onMoveDown}><ArrowDownIcon /></Button>
			</div>
			<Input aria-label={t("overview.preferences.name")} value={name} maxLength={160} disabled={rowDisabled} onChange={(event) => setName(event.target.value)} />
			<Button type="submit" variant="outline" disabled={rowDisabled || !name.trim() || name.trim() === setting.name}>{t("overview.preferences.save")}</Button>
			<Button type="button" variant={setting.isActive ? "destructive" : "outline"} disabled={rowDisabled} onClick={onToggle}>
				{t(setting.isActive ? "overview.preferences.deactivate" : "overview.preferences.activate")}</Button>
		</form>
		<div className="admin-track-description-control">
			<div><strong>{t("overview.preferences.trackDescription.label")}</strong>
				{setting.description
					// biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized by the API before it is stored.
					? <div className="admin-track-description-preview" dangerouslySetInnerHTML={{ __html: setting.description }} />
					: <span className="field-hint">{t("overview.preferences.trackDescription.empty")}</span>}</div>
			<DescriptionEditorDialog setting={setting} disabled={rowDisabled} onSave={onSaveDescription} />
		</div>
		<div className="admin-problem-statement">
			<div className="admin-problem-statement-heading"><div><Label htmlFor={inputId}>{t("overview.preferences.problemStatement.label")}</Label>
				<span className="field-hint">{t("overview.preferences.problemStatement.hint")}</span></div>
				{setting.problemStatement && <div className="admin-problem-statement-current"><FileTextIcon aria-hidden="true" />
					<div><strong title={setting.problemStatement.originalFilename}>{setting.problemStatement.originalFilename}</strong><span>{formatFileSize(setting.problemStatement.fileSize)}</span></div>
					<Button type="button" size="sm" variant="outline" disabled={download.isPending}
						onClick={() => download.mutate({ round, trackId: setting.id })}><DownloadIcon aria-hidden="true" />
						{t("overview.preferences.problemStatement.download")}</Button></div>}
			</div>
			<div className="admin-problem-statement-controls">
				<FileInput ref={fileInputRef} id={inputId} selectedFileName={file?.name} accept=".pdf,application/pdf"
					disabled={rowDisabled} onChange={(event) => { setFile(event.target.files?.[0] ?? null); setFileError(null); }} />
				<Button type="button" variant="outline" disabled={rowDisabled || !file} onClick={() => void upload()}>
					<UploadIcon aria-hidden="true" />{isUploading ? t("overview.preferences.problemStatement.uploading")
						: t(setting.problemStatement ? "overview.preferences.problemStatement.replace" : "overview.preferences.problemStatement.upload")}</Button>
				{setting.problemStatement && <ConfirmationDialog
					trigger={<Button type="button" variant="destructive" disabled={rowDisabled}><Trash2Icon aria-hidden="true" />
						{t("overview.preferences.problemStatement.delete")}</Button>}
					title={t("overview.preferences.problemStatement.deleteConfirmation.title")}
					description={t("overview.preferences.problemStatement.deleteConfirmation.description", { track: setting.name })}
					confirmLabel={t("overview.preferences.problemStatement.deleteConfirmation.confirm")}
					cancelLabel={t("actions.cancel")}
					icon={<Trash2Icon />} tone="destructive" onConfirm={() => remove.mutate({ round, trackId: setting.id })} />}
			</div>
			{fileError && <p className="admin-file-error" role="alert">{fileError}</p>}
		</div>
	</div>;
}

function DescriptionEditorDialog({ setting, disabled, onSave }: {
	setting: { id: string; name: string; description: string | null };
	disabled: boolean;
	onSave: (description: string) => Promise<unknown>;
}) {
	const t = useTranslations("Admin");
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState(setting.description ?? "");
	const [saving, setSaving] = useState(false);
	const changeOpen = (nextOpen: boolean) => {
		if (saving) return;
		if (nextOpen) setDraft(setting.description ?? "");
		setOpen(nextOpen);
	};
	const save = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setSaving(true);
		try {
			await onSave(draft);
			setOpen(false);
		} catch {
			// The owning mutation displays the localized error toast.
		} finally {
			setSaving(false);
		}
	};
	return <Dialog open={open} onOpenChange={changeOpen}>
		<Button type="button" variant="outline" disabled={disabled} onClick={() => changeOpen(true)}>
			<PencilIcon aria-hidden="true" />{t("overview.preferences.trackDescription.edit")}
		</Button>
		<DialogContent className="admin-track-description-dialog">
			<form onSubmit={save}>
				<DialogHeader><DialogTitle>{t("overview.preferences.trackDescription.dialogTitle", { track: setting.name })}</DialogTitle>
					<DialogDescription>{t("overview.preferences.trackDescription.dialogDescription")}</DialogDescription></DialogHeader>
				<RichTextEditor id={`track-description-${setting.id}`} ariaLabel={t("overview.preferences.trackDescription.label")}
					value={draft} maxLength={20_000} disabled={saving} onChange={setDraft} labels={{
						toolbar: t("overview.preferences.trackDescription.richText.toolbar"),
						bold: t("overview.preferences.trackDescription.richText.bold"),
						italic: t("overview.preferences.trackDescription.richText.italic"),
						underline: t("overview.preferences.trackDescription.richText.underline"),
						unorderedList: t("overview.preferences.trackDescription.richText.unorderedList"),
						orderedList: t("overview.preferences.trackDescription.richText.orderedList"),
						link: t("overview.preferences.trackDescription.richText.link"),
						linkTitle: t("overview.preferences.trackDescription.richText.linkTitle"),
						linkDescription: t("overview.preferences.trackDescription.richText.linkDescription"),
						linkUrl: t("overview.preferences.trackDescription.richText.linkUrl"),
						linkPlaceholder: t("overview.preferences.trackDescription.richText.linkPlaceholder"),
						linkInvalid: t("overview.preferences.trackDescription.richText.linkInvalid"),
						linkApply: t("overview.preferences.trackDescription.richText.linkApply"),
						linkRemove: t("overview.preferences.trackDescription.richText.linkRemove"),
						cancel: t("actions.cancel"),
					}} />
				<DialogFooter><DialogClose render={<Button type="button" variant="outline" disabled={saving} />}>
					{t("actions.cancel")}</DialogClose>
					<Button type="submit" disabled={saving}>{t(saving
						? "overview.preferences.trackDescription.saving" : "overview.preferences.trackDescription.save")}</Button>
				</DialogFooter>
			</form>
		</DialogContent>
	</Dialog>;
}

function formatFileSize(bytes: number) {
	return bytes < MEBIBYTE
		? `${Math.ceil(bytes / 1024)} KiB`
		: `${(bytes / MEBIBYTE).toFixed(1)} MiB`;
}

function UploadLimitCard({ kind, maxFileSize, onSaved }: {
	kind: UploadLimitKind;
	maxFileSize: number;
	onSaved: () => Promise<unknown>;
}) {
	const t = useTranslations("Admin");
	const [value, setValue] = useState(String(maxFileSize / MEBIBYTE));
	const [error, setError] = useState<string | null>(null);
	const update = useMutation(trpc.admin.setUploadLimit.mutationOptions({
		onSuccess: async (data) => {
			setValue(String(data[kind] / MEBIBYTE));
			setError(null);
			await onSaved();
			toast.success(t("overview.uploadLimits.success"));
		},
		onError: () => toast.error(t("overview.uploadLimits.error")),
	}));

	useEffect(() => {
		setValue(String(maxFileSize / MEBIBYTE));
		setError(null);
	}, [maxFileSize]);

	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const cleanValue = value.trim();
		if (!cleanValue) return setError(t("overview.uploadLimits.validation.required"));
		if (!/^\d+$/.test(cleanValue)) return setError(t("overview.uploadLimits.validation.integer"));
		const maxFileSizeMiB = Number(cleanValue);
		if (maxFileSizeMiB < 1 || maxFileSizeMiB > MAX_UPLOAD_LIMIT_MIB) {
			return setError(t("overview.uploadLimits.validation.range"));
		}
		setError(null);
		update.mutate({ kind, maxFileSizeMiB });
	};

	const inputId = `upload-limit-${kind}`;
	const errorId = `${inputId}-error`;
	return <Card className="admin-round-setting admin-upload-limit-card">
		<CardHeader><div><CardTitle>{t(`overview.uploadLimits.${kind}.title`)}</CardTitle>
			<p>{t(`overview.uploadLimits.${kind}.description`)}</p></div></CardHeader>
		<CardContent><form className="admin-upload-limit-form" onSubmit={submit} noValidate>
			<div className="admin-upload-limit-field"><Label htmlFor={inputId}>{t("overview.uploadLimits.inputLabel")}</Label>
				<div className="admin-upload-limit-input"><Input id={inputId} type="number" min="1" max={MAX_UPLOAD_LIMIT_MIB} step="1"
					inputMode="numeric" value={value} disabled={update.isPending} aria-invalid={!!error}
					aria-describedby={error ? errorId : undefined} onChange={(event) => setValue(event.target.value)} />
					<span aria-hidden="true">MiB</span></div></div>
			{error && <p className="admin-file-error" id={errorId} role="alert">{error}</p>}
			<Button type="submit" disabled={update.isPending}>{update.isPending
				? t("overview.uploadLimits.saving") : t("overview.uploadLimits.save")}</Button>
		</form></CardContent>
	</Card>;
}
