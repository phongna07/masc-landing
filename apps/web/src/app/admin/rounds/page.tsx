"use client";

import { localize, trackModes, type TrackMode } from "@masc-landing/api/rounds";
import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent } from "@masc-landing/ui/components/card";
import { ConfirmationDialog } from "@masc-landing/ui/components/confirmation-dialog";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@masc-landing/ui/components/dialog";
import { Input } from "@masc-landing/ui/components/input";
import { Label } from "@masc-landing/ui/components/label";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArchiveIcon, ArchiveRestoreIcon, ArrowDownIcon, ArrowUpIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { trpc } from "@/utils/trpc";
import { AdminEmpty, AdminError, AdminHeading, AdminLoading } from "../admin-state";

export default function RoundConfigPage() {
	const t = useTranslations("Admin.rounds");
	const tAdmin = useTranslations("Admin");
	const locale = useLocale();
	const router = useRouter();
	const rounds = useQuery(trpc.admin.roundConfig.list.queryOptions());
	const changed = async (message: string) => {
		await rounds.refetch();
		router.refresh();
		toast.success(message);
	};
	const reorder = useMutation(trpc.admin.roundConfig.reorderRounds.mutationOptions({
		onSuccess: () => changed(t("saved")), onError: () => toast.error(t("saveError")),
	}));
	const archive = useMutation(trpc.admin.roundConfig.setRoundArchived.mutationOptions({
		onSuccess: () => changed(t("saved")), onError: () => toast.error(t("saveError")),
	}));
	const remove = useMutation(trpc.admin.roundConfig.deleteRound.mutationOptions({
		onSuccess: () => changed(t("deleted")),
		onError: (error) => toast.error(error.message === "ROUND_HAS_TEAMS" || error.message === "ROUND_IN_USE"
			? t("deleteBlocked") : t("saveError")),
	}));
	const move = (index: number, direction: -1 | 1) => {
		if (!rounds.data) return;
		const orderedIds = rounds.data.map((round) => round.id);
		const target = index + direction;
		if (target < 0 || target >= orderedIds.length) return;
		[orderedIds[index], orderedIds[target]] = [orderedIds[target]!, orderedIds[index]!];
		reorder.mutate({ orderedIds });
	};
	const busy = reorder.isPending || archive.isPending || remove.isPending;

	return <>
		<div className="admin-heading-actions"><AdminHeading eyebrow={tAdmin("eyebrow")} title={t("title")} description={t("description")} />
			<CreateRoundDialog onCreated={async (id) => {
				await changed(t("created"));
				router.push(`/admin/rounds/${encodeURIComponent(id)}` as Route);
			}} /></div>
		{rounds.isPending ? <AdminLoading /> : rounds.isLoadingError
			? <AdminError title={tAdmin("errors.loadTitle")} description={t("loadError")} retry={() => rounds.refetch()} retryLabel={tAdmin("actions.retry")} />
			: rounds.data.length === 0 ? <AdminEmpty title={t("emptyTitle")} description={t("emptyDescription")} />
				: <Card className="admin-table-card"><CardContent className="admin-table-scroll"><table className="admin-table admin-round-builder-table">
					<thead><tr><th>{t("columns.order")}</th><th>{t("columns.round")}</th><th>{t("columns.admission")}</th>
						<th>{t("columns.tracks")}</th><th>{t("columns.deliverables")}</th><th>{t("columns.teams")}</th><th>{t("columns.actions")}</th></tr></thead>
					<tbody>{rounds.data.map((round, index) => {
						const registration = round.registrationPath;
						const promotions = round.admissionPaths.filter((path) => path.kind === "promotion");
						return <tr key={round.id} data-archived={round.archivedAt ? "true" : undefined}>
							<td><div className="admin-preference-order-actions">
								<Button type="button" size="icon-sm" variant="outline" aria-label={t("moveUp")} disabled={busy || index === 0}
									onClick={() => move(index, -1)}><ArrowUpIcon /></Button>
								<Button type="button" size="icon-sm" variant="outline" aria-label={t("moveDown")} disabled={busy || index === rounds.data.length - 1}
									onClick={() => move(index, 1)}><ArrowDownIcon /></Button>
							</div></td>
							<td><Link className="admin-row-link" href={`/admin/rounds/${encodeURIComponent(round.id)}` as Route}>
								<strong>{localize(round.name, locale)}</strong><span>/{round.slug}{round.archivedAt ? ` · ${t("archived")}` : ""}</span></Link></td>
							<td>{[
								registration ? t(`admissionKinds.${registration.kind}`) : null,
								...promotions.map((path) => t("promotionFrom", {
									round: localize(rounds.data.find((candidate) => candidate.id === path.sourceRoundId)?.name, locale) || path.sourceRoundId || "",
								})),
							].filter(Boolean).join(" · ") || "—"}</td>
							<td>{round.trackMode === "none" ? "—" : `${t(`trackModes.${round.trackMode}`)} (${round.tracks.length})`}</td>
							<td>{round.deliverables.filter((deliverable) => !deliverable.archivedAt).length}</td>
							<td>{round.entryCount}</td>
							<td><div className="admin-status-actions">
								<Button size="sm" variant="outline" nativeButton={false}
									render={<Link href={`/admin/rounds/${encodeURIComponent(round.id)}` as Route} />}><PencilIcon />{t("edit")}</Button>
								{round.archivedAt ? <Button size="sm" variant="outline" disabled={busy}
									onClick={() => archive.mutate({ id: round.id, archived: false })}><ArchiveRestoreIcon />{t("unarchive")}</Button>
									: <ConfirmationDialog trigger={<Button size="sm" variant="outline" disabled={busy}><ArchiveIcon />{t("archive")}</Button>}
										title={t("archiveConfirmation.title")}
										description={t("archiveConfirmation.description", { round: localize(round.name, locale) })}
										confirmLabel={t("archive")} cancelLabel={tAdmin("actions.cancel")} icon={<ArchiveIcon />}
										onConfirm={() => archive.mutate({ id: round.id, archived: true })} />}
								{round.entryCount === 0 && <ConfirmationDialog
									trigger={<Button size="sm" variant="destructive" disabled={busy}><Trash2Icon />{t("delete")}</Button>}
									title={t("deleteConfirmation.title")}
									description={t("deleteConfirmation.description", { round: localize(round.name, locale) })}
									confirmLabel={t("delete")} cancelLabel={tAdmin("actions.cancel")} icon={<Trash2Icon />} tone="destructive"
									onConfirm={() => remove.mutate({ id: round.id })} />}
							</div></td>
						</tr>;
					})}</tbody>
				</table></CardContent></Card>}
	</>;
}

function CreateRoundDialog({ onCreated }: { onCreated: (id: string) => Promise<void> }) {
	const t = useTranslations("Admin.rounds");
	const tAdmin = useTranslations("Admin");
	const [open, setOpen] = useState(false);
	const [form, setForm] = useState({
		slug: "", nameEn: "", nameVi: "", teamSizeMin: "3", teamSizeMax: "3",
		trackMode: "none" as TrackMode, preferenceCount: "3",
	});
	const [error, setError] = useState<string | null>(null);
	const create = useMutation(trpc.admin.roundConfig.createRound.mutationOptions({
		onSuccess: async ({ id }) => { setOpen(false); await onCreated(id); },
		onError: (cause) => setError(cause.message === "ROUND_SLUG_EXISTS" ? t("errors.slugExists") : t("saveError")),
	}));
	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setError(null);
		const slug = form.slug.trim().toLowerCase();
		if (!/^[a-z0-9][a-z0-9.-]{0,63}$/.test(slug)) return setError(t("errors.slug"));
		if (!form.nameEn.trim() || !form.nameVi.trim()) return setError(t("errors.name"));
		const teamSizeMin = Number(form.teamSizeMin); const teamSizeMax = Number(form.teamSizeMax);
		if (!Number.isInteger(teamSizeMin) || !Number.isInteger(teamSizeMax) || teamSizeMin < 1 || teamSizeMax > 10 || teamSizeMax < teamSizeMin) {
			return setError(t("errors.teamSize"));
		}
		create.mutate({
			slug, name: { en: form.nameEn.trim(), vi: form.nameVi.trim() }, tagline: null, description: null, eliminationMessage: null,
			teamSizeMin, teamSizeMax, trackMode: form.trackMode, preferenceCount: Number(form.preferenceCount) || 3,
		});
	};
	const field = (key: keyof typeof form) => ({
		value: form[key],
		onChange: (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value })),
	});
	return <Dialog open={open} onOpenChange={setOpen}>
		<Button onClick={() => setOpen(true)}><PlusIcon />{t("create")}</Button>
		<DialogContent className="admin-track-description-dialog">
			<form className="mail-campaign-form" onSubmit={submit} noValidate>
				<DialogHeader><DialogTitle>{t("createTitle")}</DialogTitle><DialogDescription>{t("createDescription")}</DialogDescription></DialogHeader>
				<div className="mail-form-field"><Label htmlFor="new-round-slug">{t("fields.slug")}</Label>
					<Input id="new-round-slug" placeholder="round-6" maxLength={64} {...field("slug")} />
					<span className="field-hint">{t("fields.slugHint")}</span></div>
				<div className="mail-audience-grid admin-two-column-grid">
					<div className="mail-form-field"><Label htmlFor="new-round-name-en">{t("fields.nameEn")}</Label><Input id="new-round-name-en" maxLength={160} {...field("nameEn")} /></div>
					<div className="mail-form-field"><Label htmlFor="new-round-name-vi">{t("fields.nameVi")}</Label><Input id="new-round-name-vi" maxLength={160} {...field("nameVi")} /></div>
				</div>
				<div className="mail-audience-grid">
					<div className="mail-form-field"><Label htmlFor="new-round-min">{t("fields.teamSizeMin")}</Label><Input id="new-round-min" type="number" min={1} max={10} {...field("teamSizeMin")} /></div>
					<div className="mail-form-field"><Label htmlFor="new-round-max">{t("fields.teamSizeMax")}</Label><Input id="new-round-max" type="number" min={1} max={10} {...field("teamSizeMax")} /></div>
					<div className="mail-form-field"><Label htmlFor="new-round-tracks">{t("fields.trackMode")}</Label>
						<select id="new-round-tracks" {...field("trackMode")}>
							{trackModes.map((mode) => <option key={mode} value={mode}>{t(`trackModes.${mode}`)}</option>)}</select></div>
				</div>
				{error && <p className="admin-file-error" role="alert">{error}</p>}
				<DialogFooter><DialogClose render={<Button type="button" variant="outline" disabled={create.isPending} />}>{tAdmin("actions.cancel")}</DialogClose>
					<Button type="submit" disabled={create.isPending}>{create.isPending ? t("saving") : t("create")}</Button></DialogFooter>
			</form>
		</DialogContent>
	</Dialog>;
}
