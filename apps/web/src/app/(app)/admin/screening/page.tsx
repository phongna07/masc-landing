"use client";

import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import { ConfirmationDialog } from "@masc-landing/ui/components/confirmation-dialog";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@masc-landing/ui/components/dialog";
import { Skeleton } from "@masc-landing/ui/components/skeleton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckIcon, DownloadIcon, EyeIcon, FileTextIcon, RefreshCwIcon, XIcon } from "lucide-react";
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { useRoundLabel } from "@/hooks/use-round-label";
import { trpc } from "@/utils/trpc";
import { useAdminRoundOptions } from "../use-round-options";
import { AdminPagination, AdminSearch, useListControls } from "../admin-list-controls";
import { AdminEmpty, AdminError, AdminHeading, AdminLoading, AdminMetrics, formatBirthdate, formatDate } from "../admin-state";

const pageSize = 25;
type TeamFilter = "all" | "rejected" | "pending_applications" | `track:${string}`;

export default function ScreeningPage() {
	const queryClient = useQueryClient();
	const t = useTranslations("Admin");
	const locale = useLocale();
	const router = useRouter();
	const searchParams = useSearchParams();
	const roundLabel = useRoundLabel();
	const screeningRounds = useQuery(trpc.admin.listScreeningRounds.queryOptions());
	const roundOptions = useAdminRoundOptions();
	const round = screeningRounds.data?.find((option) => option.id === searchParams.get("round"))?.id
		?? screeningRounds.data?.[0]?.id ?? null;
	const config = roundOptions.data?.find((option) => option.id === round);
	const usesTracks = (config?.trackMode ?? "none") !== "none";
	const activeTracks = config?.tracks.filter((track) => track.isActive) ?? [];
	const [teamFilter, setTeamFilter] = useState<TeamFilter>("pending_applications");
	const { text, setText, search, page, setPage } = useListControls();
	const [selectedTracks, setSelectedTracks] = useState<Record<string, string>>({});
	const [preview, setPreview] = useState<{ url: string; memberName: string; filename: string } | null>(null);
	const [proofTeam, setProofTeam] = useState<{ id: string; name: string } | null>(null);
	const [detailTeam, setDetailTeam] = useState<{ id: string; name: string } | null>(null);
	const input = { round: round ?? "" };
	const teams = useQuery({ ...trpc.admin.listScreeningTeams.queryOptions(input), enabled: !!round });
	const stats = useQuery({ ...trpc.admin.getScreeningStats.queryOptions(input), enabled: !!round });
	const refresh = () => Promise.all([
		queryClient.invalidateQueries({ queryKey: trpc.admin.listScreeningTeams.queryKey(input) }),
		queryClient.invalidateQueries({ queryKey: trpc.admin.getScreeningStats.queryKey(input) }),
	]);
	const decide = useMutation(trpc.admin.decideScreeningTeam.mutationOptions({
		onSuccess: async () => { await refresh(); toast.success(t("screening.decisionSuccess")); },
		onError: async () => { await refresh(); toast.error(t("screening.conflict")); },
	}));
	const assign = useMutation(trpc.admin.assignTrack.mutationOptions({
		onSuccess: async () => { await refresh(); toast.success(t("screening.assignmentSuccess")); },
		onError: async () => { await refresh(); toast.error(t("screening.conflict")); },
	}));
	const fileUrl = useMutation(trpc.admin.createScreeningFileUrl.mutationOptions({
		onError: () => toast.error(t("teams.cvError")),
	}));
	const previewCv = async (teamId: string, fileId: string, memberName: string, filename: string) => {
		try {
			const { url } = await fileUrl.mutateAsync({ teamId, fileId, disposition: "inline" });
			setPreview({ url, memberName, filename });
		} catch { /* mutation callback shows the localized error */ }
	};
	const downloadCv = async (teamId: string, fileId: string) => {
		try {
			const { url } = await fileUrl.mutateAsync({ teamId, fileId, disposition: "attachment" });
			window.open(url, "_blank", "noopener,noreferrer");
		} catch { /* mutation callback shows the localized error */ }
	};
	const teamFilters: TeamFilter[] = ["all", "rejected", "pending_applications",
		...(usesTracks ? activeTracks.map((track) => `track:${track.id}` as const) : [])];
	const query = search.toLowerCase();
	const matching = teams.data?.filter((team) => {
		if (query && ![team.name, team.captainName, team.captainEmail, ...team.members.map((member) => member.fullName)]
			.some((value) => value?.toLowerCase().includes(query))) return false;
		if (teamFilter === "all") return true;
		if (teamFilter === "rejected") return team.status === "rejected";
		if (teamFilter === "pending_applications") {
			return team.status !== "rejected" && (usesTracks ? team.assignedTrack === null : team.status === "pending");
		}
		return team.assignedTrack?.id === teamFilter.slice("track:".length);
	}) ?? [];
	// Approving the last team on a page leaves that page empty, so step back to one that has teams.
	const currentPage = Math.min(page, Math.max(0, Math.ceil(matching.length / pageSize) - 1));
	const visible = matching.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
	const trackChoices = (team: { preferences: { id: string; name: string }[] }) =>
		config?.trackMode === "ranked_preferences" && team.preferences.length ? team.preferences : activeTracks;

	if (screeningRounds.isPending) return <AdminLoading />;
	if (screeningRounds.isLoadingError) return <AdminError title={t("errors.loadTitle")} description={t("screening.loadError")}
		retry={() => screeningRounds.refetch()} retryLabel={t("actions.retry")} />;
	if (!round) return <><AdminHeading eyebrow={t("eyebrow")} title={t("screening.title")} description={t("screening.description")} />
		<AdminEmpty title={t("screening.noRoundsTitle")} description={t("screening.noRoundsDescription")} /></>;
	return <>
		<AdminHeading eyebrow={t("eyebrow")} title={t("screening.roundTitle", { roundLabel: roundLabel(round) })} description={t("screening.description")} />
		{screeningRounds.data.length > 1 && <div className="admin-status-actions admin-status-filter" role="group" aria-label={t("screening.roundPicker")}>
			{screeningRounds.data.map((option) => <Button key={option.id} size="sm" variant="ghost" aria-pressed={option.id === round}
				className="admin-status-filter-button" onClick={() => {
					setTeamFilter("pending_applications");
					setText("");
					router.replace(`/admin/screening?round=${encodeURIComponent(option.id)}` as Route);
				}}>{roundLabel(option.id)}</Button>)}
		</div>}
		<AdminMetrics label={t("screening.summaryLabel")} isPending={stats.isPending} isError={stats.isLoadingError}
			errorLabel={t("stats.error")} retry={() => stats.refetch()} retryLabel={t("actions.retry")} locale={locale} metrics={[
				{ label: t("stats.totalTeams"), value: stats.data?.totalTeams },
				...(config?.trackMode === "ranked_preferences" ? [{ label: t("screening.stats.waitingForPreferences"), value: stats.data?.waitingForPreferences }] : []),
				{ label: t("screening.stats.pendingScreening"), value: stats.data?.pendingScreening },
				{ label: t("stats.approvedTeams"), value: stats.data?.approvedTeams },
				{ label: t("stats.rejectedTeams"), value: stats.data?.rejectedTeams },
				...(usesTracks ? [{ label: t("screening.stats.assignedTeams"), value: stats.data?.assignedTeams }] : []),
			]} />
		{usesTracks && (stats.isPending ? <TrackDistributionSkeleton /> : stats.data
			? <TrackDistribution tracks={stats.data.trackAssignments} locale={locale} /> : null)}
		<div className="admin-team-toolbar screening-toolbar" role="toolbar" aria-label={t("screening.teamFilter")}>
			<span className="screening-displayed-count">{t("screening.displayedTeams", { count: matching.length })}</span>
			<span className="screening-filter-label">{t("screening.filterLabel")}</span>
			{teamFilters.map((filter) => <Button key={filter}
				aria-pressed={teamFilter === filter} className="admin-status-filter-button" data-status={filter}
				size="sm" variant="ghost" onClick={() => { setTeamFilter(filter); setPage(0); }}>
				{filter === "all" ? t("teams.filterAll")
					: filter === "rejected" ? t("screening.filterRejectedTeams")
						: filter === "pending_applications" ? t("screening.filterPendingApplications")
							: activeTracks.find((track) => `track:${track.id}` === filter)?.name}</Button>)}
			<Button variant="outline" onClick={() => Promise.all([teams.refetch(), stats.refetch()])}
				disabled={teams.isFetching || stats.isFetching}>
				<RefreshCwIcon />{t("actions.retry")}
			</Button>
		</div>
		<AdminSearch label={t("screening.search")} value={text} onChange={setText} />
		{teams.isPending ? <AdminLoading /> : teams.isLoadingError ? <AdminError title={t("errors.loadTitle")}
			description={t("screening.loadError")} retry={() => teams.refetch()} retryLabel={t("actions.retry")} />
			: teams.data.length === 0 ? <AdminEmpty title={t("screening.emptyTitle")} description={t("screening.emptyDescription")} />
				: matching.length === 0 ? <AdminEmpty title={t("screening.noMatchesTitle")} description={t("screening.noMatchesDescription")} />
				: <><Card className="admin-table-card"><CardContent className="admin-table-scroll">
					<table className="admin-table screening-table"><thead><tr>
						<th>{t("fields.team")}</th><th>{t("teams.admissionMethod")}</th>
						<th>{t("fields.status")}</th>
						{usesTracks && <><th>{t("fields.preferenceStatus")}</th>
							<th>{t("fields.preferences")}</th><th>{t("fields.assignedTrack")}</th></>}
						<th>{t("teams.cv")}</th><th>{t("screening.proofs.column")}</th>
						<th>{t("screening.details.column")}</th><th>{t("fields.created")}</th><th>{t("screening.actions")}</th>
					</tr></thead><tbody>{visible.map((team) => {
						const selectedTrack = selectedTracks[team.id] ?? team.assignedTrack?.id ?? "";
						const isApplication = team.admissionKind === "application";
						const preferencesReady = config?.trackMode !== "ranked_preferences" || team.preferenceStatus !== "not_submitted";
						const canChoose = usesTracks && preferencesReady;
						const canOfferApproval = isApplication && (team.status === "pending" || team.status === "rejected") && preferencesReady;
						const canApprove = canOfferApproval && (!usesTracks || !!selectedTrack);
						const canAssign = team.status === "approved" && canChoose && !!selectedTrack && selectedTrack !== team.assignedTrack?.id;
						const hasFiles = team.members.some((member) => member.cv || member.proofCount > 0);
						return <tr key={team.id}>
							<td><strong>{team.name}</strong><span>{team.captainName}</span><span>{team.captainEmail}</span></td>
							<td>{t(`values.admissionKind.${team.admissionKind}`)}</td>
							<td><span className={`status-badge status-${team.status}`}>{t(`values.status.${team.status}`)}</span></td>
							{usesTracks && <><td><PreferenceStatus status={team.preferenceStatus} /></td>
								<td><PreferenceList preferences={team.preferences} /></td>
								<td>{team.assignedTrack?.name ?? "—"}</td></>}
							<td>{hasFiles ? <div className="screening-cvs">
								{team.members.map((member) => <div key={member.id}><span>{member.fullName}</span>
									{member.cv ? <div className="admin-status-actions">
										<Button size="sm" variant="outline" disabled={fileUrl.isPending}
											onClick={() => previewCv(team.id, member.cv!.id, member.fullName, member.cv!.filename)}><EyeIcon />{t("teams.previewCv")}</Button>
										<Button size="sm" variant="outline" disabled={fileUrl.isPending}
											onClick={() => downloadCv(team.id, member.cv!.id)}><DownloadIcon />{t("teams.downloadCv")}</Button>
									</div> : <span>—</span>}</div>)}
							</div> : t("values.notApplicable")}</td>
							<td>{hasFiles ? <div className="screening-proofs-summary">
								{team.members.map((member) => <span key={member.id}>{member.fullName}: {t("screening.proofs.count", {
									count: member.proofCount,
								})}</span>)}
								{team.members.some((member) => member.proofCount > 0) && <Button size="sm" variant="outline"
									onClick={() => setProofTeam({ id: team.id, name: team.name })}>
									<EyeIcon />{t("screening.proofs.open")}</Button>}
							</div> : t("values.notApplicable")}</td>
							<td><Button size="sm" variant="outline" onClick={() => setDetailTeam({ id: team.id, name: team.name })}>
								<EyeIcon />{t("screening.details.open")}</Button></td>
							<td>{formatDate(team.readyAt, locale)}</td>
							<td><div className="screening-actions">
								{canChoose && <select className="admin-track-select" value={selectedTrack}
									onChange={(event) => setSelectedTracks((current) => ({ ...current, [team.id]: event.target.value }))}>
									<option value="">{t("screening.selectTrack")}</option>
									{trackChoices(team).map((track) => <option key={track.id} value={track.id}>{track.name}</option>)}
								</select>}
								{canOfferApproval && <ConfirmationDialog trigger={<Button disabled={!canApprove || decide.isPending}>
									<CheckIcon />{team.status === "rejected" ? t("screening.reapprove") : t("teams.approve")}</Button>}
									title={team.status === "rejected" ? t("screening.reapproveTitle") : t("screening.approveTitle")}
									description={team.status === "rejected"
										? t("screening.reapproveDescription", { team: team.name })
										: t("screening.approveDescription", { team: team.name })}
									confirmLabel={team.status === "rejected" ? t("screening.reapprove") : t("teams.approve")}
									cancelLabel={t("actions.cancel")} icon={<CheckIcon />} tone="success"
									onConfirm={() => decide.mutate({ round, teamId: team.id, status: "approved", trackId: selectedTrack || undefined })} />}
								{team.status === "pending" && isApplication &&
									<ConfirmationDialog trigger={<Button variant="destructive" disabled={!preferencesReady || decide.isPending}><XIcon />{t("teams.reject")}</Button>}
										title={t("screening.rejectTitle")} description={t("screening.rejectDescription", { team: team.name })}
										confirmLabel={t("teams.reject")} cancelLabel={t("actions.cancel")} icon={<XIcon />} tone="destructive"
										onConfirm={() => decide.mutate({ round, teamId: team.id, status: "rejected" })} />}
								{team.status === "approved" && canChoose && <Button disabled={!canAssign || assign.isPending}
									onClick={() => assign.mutate({ round, teamId: team.id, trackId: selectedTrack })}>
									{team.preferenceStatus === "assigned" ? t("screening.reassign") : t("screening.assign")}</Button>}
								{!preferencesReady && <span>{t("screening.waitingPreferences")}</span>}
							</div></td>
						</tr>;
					})}</tbody></table>
				</CardContent></Card>
				{matching.length > pageSize && <AdminPagination page={currentPage} pageSize={pageSize} total={matching.length} onChange={setPage} />}</>}
		<Dialog open={preview !== null} onOpenChange={(open) => { if (!open) setPreview(null); }}>
			<DialogContent className="screening-cv-dialog">
				<DialogHeader className="screening-cv-dialog-header">
					<DialogTitle>{t("screening.previewTitle", { name: preview?.memberName ?? "" })}</DialogTitle>
					<DialogDescription>{preview?.filename}</DialogDescription>
				</DialogHeader>
				<DialogClose className="screening-cv-dialog-close"
					render={<Button type="button" variant="ghost" size="icon" aria-label={t("actions.close")} />}>
					<XIcon aria-hidden="true" />
				</DialogClose>
				{preview && <iframe className="screening-cv-preview" src={preview.url}
					title={t("screening.previewFrameTitle", { filename: preview.filename })} />}
			</DialogContent>
		</Dialog>
		{proofTeam && <ProofsDialog round={round} team={proofTeam} onClose={() => setProofTeam(null)} />}
		{detailTeam && <TeamDetailDialog round={round} usesTracks={usesTracks} team={detailTeam} onClose={() => setDetailTeam(null)} />}
	</>;
}

function TeamDetailDialog({ round, usesTracks, team, onClose }: {
	round: string;
	usesTracks: boolean;
	team: { id: string; name: string };
	onClose: () => void;
}) {
	const t = useTranslations("Admin");
	const locale = useLocale();
	const detail = useQuery(trpc.admin.getScreeningTeamDetail.queryOptions({ round, teamId: team.id }));
	const notProvided = t("values.notProvided");
	return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
		<DialogContent className="screening-detail-dialog">
			<DialogHeader className="screening-detail-dialog-header">
				<DialogTitle>{t("screening.details.dialogTitle", { team: team.name })}</DialogTitle>
				<DialogDescription>{t("screening.details.dialogDescription")}</DialogDescription>
			</DialogHeader>
			<DialogClose className="screening-cv-dialog-close"
				render={<Button type="button" variant="ghost" size="icon" aria-label={t("actions.close")} />}>
				<XIcon aria-hidden="true" />
			</DialogClose>
			<div className="screening-detail-dialog-body">
				{detail.isPending ? <div className="screening-detail-loading" role="status" aria-label={t("actions.loading")}>
					<Skeleton className="h-48 w-full" /><Skeleton className="h-48 w-full" />
				</div> : detail.isLoadingError ? <div className="screening-detail-error" role="alert">
					<p>{t("screening.details.loadError")}</p>
					<Button variant="outline" onClick={() => detail.refetch()}><RefreshCwIcon />{t("actions.retry")}</Button>
				</div> : <>
					<div className="screening-detail-summary">
						<Card className="dashboard-card"><CardHeader><CardTitle>{t("screening.details.registration")}</CardTitle></CardHeader>
							<CardContent className="detail-list">
								<Detail label={t("fields.team")} value={detail.data.name} />
								<Detail label={t("fields.status")} value={t(`values.status.${detail.data.status}`)} />
								<Detail label={t("fields.isEliminated")} value={t(`values.boolean.${detail.data.isEliminated}`)} />
								<Detail label={t("teams.admissionMethod")} value={t(`values.admissionKind.${detail.data.admissionKind}`)} />
								<Detail label={t("fields.created")} value={formatDate(detail.data.createdAt, locale)} />
								{usesTracks && <><Detail label={t("screening.details.preferenceSubmittedAt")} value={detail.data.preferenceSubmittedAt
									? formatDate(detail.data.preferenceSubmittedAt, locale) : notProvided} />
								<Detail label={t("screening.details.assignedAt")} value={detail.data.trackAssignedAt
									? formatDate(detail.data.trackAssignedAt, locale) : notProvided} /></>}
								<Detail label={t("fields.awarenessSource")} value={detail.data.awarenessSource
									? t(`values.awarenessSource.${detail.data.awarenessSource}`) : notProvided} />
								<Detail label={t("screening.details.awarenessDetail")} value={detail.data.awarenessSourceDetail || notProvided} />
								{usesTracks && <><Detail label={t("fields.preferenceStatus")} value={t(`values.preferenceStatus.${detail.data.preferenceStatus}`)} />
								<Detail label={t("fields.preferences")} value={detail.data.preferences.length
									? detail.data.preferences.map((preference, index) => `${index + 1}. ${preference.name}`).join(" · ") : notProvided} />
								<Detail label={t("fields.assignedTrack")} value={detail.data.assignedTrack?.name ?? notProvided} /></>}
								{Object.entries(detail.data.answers).map(([key, value]) => <Detail key={key} label={key} value={value} />)}
							</CardContent>
						</Card>
						<Card className="dashboard-card"><CardHeader><CardTitle>{t("screening.details.captainContact")}</CardTitle></CardHeader>
							<CardContent className="detail-list">
								<Detail label={t("fields.name")} value={detail.data.captainName ?? notProvided} />
								<Detail label={t("fields.email")} value={detail.data.captainEmail ?? notProvided} />
								<Detail label={t("fields.phone")} value={detail.data.captainPhone} />
								<Detail label={t("fields.facebookProfile")} value={detail.data.members.find((member) => member.isCaptain)?.facebookProfileUrl
									? <FacebookLink url={detail.data.members.find((member) => member.isCaptain)!.facebookProfileUrl!} /> : notProvided} />
							</CardContent>
						</Card>
					</div>
					<Card className="dashboard-card screening-detail-members"><CardHeader><CardTitle>{t("screening.details.members")}</CardTitle></CardHeader>
						<CardContent className="screening-detail-member-list">{detail.data.members.map((member) => <section key={member.email}>
							<h3>{member.fullName}</h3>
							<dl className="detail-list">
								<Detail label={t("fields.role")} value={member.isCaptain
									? t("values.captain") : t("screening.details.memberRole")} />
								<Detail label={t("fields.email")} value={member.email} />
								<Detail label={t("fields.birthdate")} value={formatBirthdate(member.birthdate, locale)} />
								<Detail label={t("fields.university")} value={member.universityName} />
								<Detail label={t("fields.phone")} value={member.phone ?? notProvided} />
								<Detail label={t("fields.facebookProfile")} value={member.facebookProfileUrl
									? <FacebookLink url={member.facebookProfileUrl} /> : notProvided} />
							</dl>
						</section>)}</CardContent>
					</Card>
				</>}
			</div>
		</DialogContent>
	</Dialog>;
}

function FacebookLink({ url }: { url: string }) {
	return <a className="facebook-profile-link" href={url} target="_blank" rel="noopener noreferrer" title={url}>{url}</a>;
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
	return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

function ProofsDialog({ round, team, onClose }: { round: string; team: { id: string; name: string }; onClose: () => void }) {
	const t = useTranslations("Admin");
	const locale = useLocale();
	const [preview, setPreview] = useState<{
		url: string; filename: string; memberName: string; kind: "image" | "pdf";
	} | null>(null);
	const [previewError, setPreviewError] = useState(false);
	const detail = useQuery(trpc.admin.getScreeningTeamDetail.queryOptions({ round, teamId: team.id }));
	const proofs = { ...detail, data: detail.data?.members };
	const proofUrl = useMutation(trpc.admin.createScreeningFileUrl.mutationOptions({
		onError: () => toast.error(t("screening.proofs.urlError")),
	}));
	const openPreview = async (memberName: string, proof: {
		id: string; filename: string; mimeType: string;
	}) => {
		try {
			const { url } = await proofUrl.mutateAsync({ teamId: team.id, fileId: proof.id, disposition: "inline" });
			setPreviewError(false);
			setPreview({
				url,
				filename: proof.filename,
				memberName,
				kind: proof.mimeType.startsWith("image/") ? "image" : "pdf",
			});
		} catch { /* mutation callback shows the localized error */ }
	};
	const download = async (proofId: string) => {
		try {
			const { url } = await proofUrl.mutateAsync({ teamId: team.id, fileId: proofId, disposition: "attachment" });
			window.open(url, "_blank", "noopener,noreferrer");
		} catch { /* mutation callback shows the localized error */ }
	};
	return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
		<DialogContent className="screening-proof-dialog">
			<DialogHeader className="screening-proof-dialog-header">
				<DialogTitle>{t("screening.proofs.dialogTitle", { team: team.name })}</DialogTitle>
				<DialogDescription>{t("screening.proofs.dialogDescription")}</DialogDescription>
			</DialogHeader>
			<DialogClose className="screening-cv-dialog-close"
				render={<Button type="button" variant="ghost" size="icon" aria-label={t("actions.close")} />}>
				<XIcon aria-hidden="true" />
			</DialogClose>
			<div className="screening-proof-dialog-body">
				<div className="screening-proof-members">
					{proofs.isPending ? <Skeleton className="h-48 w-full" /> : proofs.isLoadingError
						? <div className="screening-proof-state"><p>{t("screening.proofs.loadError")}</p>
							<Button variant="outline" onClick={() => detail.refetch()}><RefreshCwIcon />{t("actions.retry")}</Button></div>
						: (proofs.data ?? []).map((member) => <section key={member.id}>
							<h3>{member.fullName}</h3>
							{member.proofs.length ? <ul>{member.proofs.map((proof) => <li key={proof.id}>
								<FileTextIcon aria-hidden="true" />
								<span><strong>{proof.filename}</strong><small>{formatProofBytes(proof.fileSize, locale)}</small></span>
								<div className="admin-status-actions">
									{canPreview(proof.mimeType) && <Button size="sm" variant="outline" disabled={proofUrl.isPending}
										onClick={() => openPreview(member.fullName, proof)}>
										<EyeIcon />{t("screening.proofs.preview")}</Button>}
									<Button size="sm" variant="outline" disabled={proofUrl.isPending}
										onClick={() => download(proof.id)}>
										<DownloadIcon />{t("screening.proofs.download")}</Button>
								</div>
							</li>)}</ul> : <p>{t("screening.proofs.noProofs")}</p>}
						</section>)}
				</div>
				<div className="screening-proof-preview">
					{preview ? <>
						<div><strong>{preview.filename}</strong><span>{preview.memberName}</span></div>
						{preview.kind === "image"
							? <img src={preview.url} alt={t("screening.proofs.imageAlt", { filename: preview.filename })}
								onError={() => setPreviewError(true)} />
							: <iframe src={preview.url} onError={() => setPreviewError(true)}
								title={t("screening.proofs.previewFrameTitle", { filename: preview.filename })} />}
						{previewError && <p className="admin-file-error">{t("screening.proofs.previewError")}</p>}
					</> : <div className="screening-proof-preview-empty">
						<EyeIcon aria-hidden="true" /><p>{t("screening.proofs.selectPreview")}</p>
					</div>}
				</div>
			</div>
		</DialogContent>
	</Dialog>;
}

/** Browsers can show images and PDFs. Office files can only be downloaded. */
function canPreview(mimeType: string) {
	return mimeType.startsWith("image/") || mimeType === "application/pdf";
}

function formatProofBytes(bytes: number, locale: string) {
	if (bytes < 1024) return `${bytes} B`;
	const units = ["KB", "MB", "GB"];
	const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length);
	return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / 1024 ** exponent)} ${units[exponent - 1]}`;
}

function PreferenceStatus({ status }: { status: "not_submitted" | "submitted" | "assigned" }) {
	const t = useTranslations("Admin");
	return <span className={`preference-status preference-status-${status}`}>{t(`values.preferenceStatus.${status}`)}</span>;
}

function PreferenceList({ preferences }: { preferences: { id: string; name: string }[] }) {
	return preferences.length ? <ol className="admin-preference-list">{preferences.map((preference, index) =>
		<li key={preference.id}>{index + 1}{`) `}{preference.name}</li>)}</ol> : <>—</>;
}

function TrackDistribution({ tracks, locale }: {
	tracks: { trackId: string; trackName: string; assignedTeams: number }[];
	locale: string;
}) {
	const t = useTranslations("Admin");
	const totalAssignments = tracks.reduce((total, track) => total + track.assignedTeams, 0);
	const numberFormatter = new Intl.NumberFormat(locale);
	const percentageFormatter = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
	const tracksWithShares = tracks.map((track) => ({
		...track,
		share: totalAssignments === 0 ? 1 / tracks.length : track.assignedTeams / totalAssignments,
	}));
	const summary = tracksWithShares.map((track) => `${track.trackName}: ${numberFormatter.format(track.assignedTeams)}, ${percentageFormatter.format(track.share)}`).join("; ");

	return <Card className="screening-track-distribution">
		<CardHeader className="screening-track-distribution-header">
			<CardTitle id="screening-track-distribution-title">{t("screening.trackDistribution.title")}</CardTitle>
			<p>{t("screening.trackDistribution.description")}</p>
		</CardHeader>
		<CardContent>
			{tracks.length === 0 ? <p className="screening-track-unavailable">{t("screening.trackDistribution.unavailable")}</p> : <>
				<div className="screening-track-bar" role="img"
					aria-label={t("screening.trackDistribution.ariaLabel", { summary })}>
					{tracksWithShares.map((track, index) => <span aria-hidden="true" className="screening-track-segment"
						data-color={index % 5} key={track.trackId} style={{ width: `${track.share * 100}%` }} />)}
				</div>
				<ul className="screening-track-legend" aria-labelledby="screening-track-distribution-title">
					{tracksWithShares.map((track, index) => <li key={track.trackId}>
						<span aria-hidden="true" className="screening-track-marker" data-color={index % 5} />
						<span className="screening-track-legend-copy"><strong>{track.trackName}</strong>
							<span>{t("screening.trackDistribution.teamCount", { count: track.assignedTeams })}</span></span>
						<span className="screening-track-percentage">{percentageFormatter.format(track.share)}</span>
					</li>)}
				</ul>
				{totalAssignments === 0 && <p className="screening-track-zero-note">{t("screening.trackDistribution.zeroAssignments")}</p>}
			</>}
		</CardContent>
	</Card>;
}

function TrackDistributionSkeleton() {
	return <Card className="screening-track-distribution" aria-hidden="true">
		<CardHeader className="screening-track-distribution-header">
			<Skeleton className="screening-track-title-skeleton" />
			<Skeleton className="screening-track-copy-skeleton" />
		</CardHeader>
		<CardContent><Skeleton className="screening-track-bar-skeleton" />
			<div className="screening-track-legend-skeleton"><Skeleton /><Skeleton /><Skeleton /></div>
		</CardContent>
	</Card>;
}
