"use client";

import type { RoundId } from "@masc-landing/api/rounds";
import { awarenessSources } from "@masc-landing/api/registration-schema";
import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent } from "@masc-landing/ui/components/card";
import { ConfirmationDialog } from "@masc-landing/ui/components/confirmation-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@masc-landing/ui/components/dropdown-menu";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRightIcon, BanIcon, ChevronDownIcon, ChevronRightIcon, FileSpreadsheetIcon, RotateCcwIcon } from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { useRoundLabel } from "@/hooks/use-round-label";
import { trpc } from "@/utils/trpc";
import { AdminPagination, AdminSearch, useListControls } from "../admin-list-controls";
import { AdminEmpty, AdminError, AdminHeading, AdminLoading, AdminMetrics, formatDate } from "../admin-state";
import { promotionTargets, useAdminRoundOptions } from "../use-round-options";
import { exportTeamsToExcel } from "./team-excel-export";

export default function RoundTeamList({ round, slug }: { round: RoundId; slug: string }) {
  const queryClient = useQueryClient();
  const t = useTranslations("Admin"); const locale = useLocale();
  const roundLabel = useRoundLabel();
  const roundOptions = useAdminRoundOptions();
  const config = roundOptions.data?.find((option) => option.id === round);
  const targets = promotionTargets(roundOptions.data, round).map((target) => target.id);
  const usesTracks = (config?.trackMode ?? "none") !== "none";
  // Selected team ids and whether each one is eliminated. A selection can span several pages.
  const [selection, setSelection] = useState<ReadonlyMap<string, boolean>>(new Map());
  const selected = [...selection.keys()];
  const clearSelection = () => setSelection(new Map());
  const [eliminationTarget, setEliminationTarget] = useState<boolean | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "approved" | "rejected">("all");
  const [isExporting, setIsExporting] = useState(false);
  const { text, setText, search, page, setPage } = useListControls();
  const teams = useQuery(trpc.admin.listTeams.queryOptions({
    round, search, page, status: statusFilter === "all" ? undefined : statusFilter,
  }, { placeholderData: keepPreviousData }));
  const stats = useQuery(trpc.admin.getTeamStats.queryOptions({ round }));
  const promote = useMutation(trpc.admin.promoteTeams.mutationOptions({
    onSuccess: async ({ results }) => {
      const succeeded = results.filter((result) => result.success).length;
      const failed = results.length - succeeded;
      const conflicts = results.flatMap((result) => result.success ? [] : result.conflictingEmails).join(", ");
      toast.success(t("teams.promotionResult", { succeeded, failed }), {
        description: conflicts ? t("teams.promotionConflicts", { emails: conflicts }) : undefined,
      }); clearSelection();
      await queryClient.invalidateQueries({ queryKey: trpc.admin.listTeams.queryKey() });
    }, onError: () => toast.error(t("teams.promotionError"))
  }));
  const setEliminated = useMutation(trpc.admin.setTeamsEliminated.mutationOptions({
    onSuccess: async ({ updatedCount, isEliminated }, variables) => {
      toast.success(t(isEliminated ? "teams.elimination.markSuccess" : "teams.elimination.restoreSuccess", { count: updatedCount }));
      clearSelection();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: trpc.admin.listTeams.queryKey() }),
        queryClient.invalidateQueries({ queryKey: trpc.admin.getTeamStats.queryKey({ round }) }),
        ...variables.teamIds.map((teamId) => queryClient.invalidateQueries({
          queryKey: trpc.admin.getTeam.queryKey({ round, teamId }),
        })),
      ]);
    },
    onError: () => toast.error(t("teams.elimination.error")),
  }));
  const visibleTeams = teams.data?.items ?? [];
  const awarenessSourceCounts = stats.data?.awarenessSourceCounts;
  const showAwarenessSource = !!awarenessSourceCounts;
  const awarenessMetrics = awarenessSourceCounts
    ? awarenessSources.map((source) => ({
      label: t(`values.awarenessSource.${source}`),
      value: awarenessSourceCounts[source],
    }))
    : [];
  // The server accepts up to 500 teams at once.
  const selectable = teams.data?.selectable.slice(0, 500) ?? [];
  const hasEliminatedSelection = [...selection.values()].some(Boolean);
  const allSelected = selectable.length > 0 && selectable.every((team) => selection.has(team.id));
  const toggleAll = () => setSelection(new Map(allSelected ? [] : selectable.map((team) => [team.id, team.isEliminated])));
  const toggleTeam = (team: { id: string; isEliminated: boolean }) => setSelection((current) => {
    const next = new Map(current);
    if (!next.delete(team.id) && next.size < 500) next.set(team.id, team.isEliminated);
    return next;
  });
  const runPromotion = (targetRound: RoundId) => {
    if (selected.length) promote.mutate({ sourceRound: round, targetRound, teamIds: selected });
  };
  const runExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const exportedTeams = await queryClient.fetchQuery({
        ...trpc.admin.exportTeams.queryOptions({ round }),
        staleTime: 0,
      });
      await exportTeamsToExcel(roundLabel(round), exportedTeams, config?.registrationForm?.customFields ?? [], locale);
      toast.success(t("teams.exportSuccess", { count: exportedTeams.length }));
    } catch {
      toast.error(t("teams.exportError"));
    } finally {
      setIsExporting(false);
    }
  };
  const runEliminationUpdate = () => {
    if (!selected.length || eliminationTarget === null) return;
    setEliminated.mutate({ round, teamIds: selected, isEliminated: eliminationTarget });
  };
  return <><Link className="admin-back-link" href="/admin/teams">← {t("teams.backToRounds")}</Link>
    <AdminHeading eyebrow={t("eyebrow")} title={t("teams.roundTitle", { roundLabel: roundLabel(round) })} description={t("teams.roundDescription", { roundLabel: roundLabel(round) })} />
    <AdminMetrics label={t("stats.label")} isPending={stats.isPending} isError={stats.isLoadingError} errorLabel={t("stats.error")}
      retry={() => stats.refetch()} retryLabel={t("actions.retry")} locale={locale} metrics={[
        { label: t("stats.totalTeams"), value: stats.data?.totalTeams }, { label: t("stats.totalParticipants"), value: stats.data?.totalParticipants },
        { label: t("stats.pendingTeams"), value: stats.data?.pendingTeams }, { label: t("stats.approvedTeams"), value: stats.data?.approvedTeams },
        { label: t("stats.rejectedTeams"), value: stats.data?.rejectedTeams }, { label: t("stats.eliminatedTeams"), value: stats.data?.eliminatedTeams },
        ...awarenessMetrics,
      ]} />
    <div className="admin-team-toolbar">
      <div className="admin-status-actions admin-team-actions">
        <Button aria-busy={isExporting} disabled={!stats.data?.totalTeams || isExporting}
          variant="outline" onClick={runExport}>
          <FileSpreadsheetIcon />{isExporting ? t("teams.exportingExcel") : t("teams.exportExcel")}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button aria-busy={setEliminated.isPending}
            disabled={!selected.length || setEliminated.isPending} variant="outline" />}>
            <BanIcon />{t("teams.elimination.button")}<ChevronDownIcon />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={() => setEliminationTarget(true)} variant="destructive">
              <BanIcon />{t("teams.elimination.mark", { count: selected.length })}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEliminationTarget(false)}>
              <RotateCcwIcon />{t("teams.elimination.restore", { count: selected.length })}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {targets.map((targetRound) => <ConfirmationDialog
          key={targetRound}
          trigger={<Button aria-busy={promote.isPending} className="admin-promotion-button"
            disabled={!selected.length || promote.isPending || hasEliminatedSelection}
            aria-describedby={hasEliminatedSelection ? "promotion-elimination-blocked" : undefined}
            title={hasEliminatedSelection ? t("teams.elimination.promotionBlocked") : undefined}>
            <ArrowUpRightIcon />{t("teams.promoteSelected", { roundLabel: roundLabel(targetRound), count: selected.length })}</Button>}
          title={t("teams.promotionConfirmation.title", { count: selected.length, roundLabel: roundLabel(targetRound) })}
          description={t("teams.promotionConfirmation.description", { count: selected.length, roundLabel: roundLabel(targetRound) })}
          confirmLabel={t("teams.promotionConfirmation.confirm", { count: selected.length })}
          cancelLabel={t("actions.cancel")}
          icon={<ArrowUpRightIcon />}
          onConfirm={() => runPromotion(targetRound)}
        />)}
        {hasEliminatedSelection && targets.length > 0 && <span
          className="admin-promotion-blocked" id="promotion-elimination-blocked" role="status">
          {t("teams.elimination.promotionBlocked")}
        </span>}
      </div>
      <div className="admin-status-actions admin-status-filter" role="group" aria-label={t("teams.statusFilter")}>
        {(["all", "pending", "approved", "rejected"] as const).map((status) => <Button
          aria-pressed={statusFilter === status} className="admin-status-filter-button" data-status={status} key={status}
          size="sm" variant="ghost" onClick={() => { setStatusFilter(status); setPage(0); clearSelection(); }}>
          {status === "all" ? t("teams.filterAll") : t(`values.status.${status}`)}</Button>)}
      </div>
    </div>
    <div className="admin-list-toolbar"><AdminSearch label={t("teams.search")} value={text}
      onChange={(value) => { setText(value); clearSelection(); }} /></div>
    {teams.isPending ? <AdminLoading /> : teams.isLoadingError ? <AdminError title={t("errors.loadTitle")} description={t("errors.teams")}
      retry={() => teams.refetch()} retryLabel={t("actions.retry")} /> : visibleTeams.length === 0 ?
      <AdminEmpty title={t(search || statusFilter !== "all" ? "teams.noMatches" : "teams.emptyTitle")}
        description={t(search || statusFilter !== "all" ? "teams.noMatchesDescription" : "teams.emptyDescription")} /> :
      <><Card className="admin-table-card"><CardContent className="admin-table-scroll"><table className="admin-table admin-team-table">
        <thead><tr><th><input type="checkbox" aria-label={t("teams.selectAll")} checked={allSelected} disabled={!selectable.length} onChange={toggleAll} /></th>
          <th>{t("fields.team")}</th><th>{t("fields.captain")}</th><th>{t("fields.members")}</th>
          {showAwarenessSource && <th>{t("fields.awarenessSource")}</th>}
          <th>{t("fields.admissionKind")}</th>
          {usesTracks && <><th>{t("fields.preferenceStatus")}</th><th>{t("fields.preferences")}</th>
            <th>{t("fields.assignedTrack")}</th></>}
          <th>{t("fields.status")}</th><th>{t("fields.isEliminated")}</th><th>{t("fields.created")}</th><th /></tr></thead>
        <tbody>{visibleTeams.map((team) => {
          const awarenessSource = team.awarenessSource
            ? `${t(`values.awarenessSource.${team.awarenessSource}`)}${team.awarenessSourceDetail ? ` — ${team.awarenessSourceDetail}` : ""}`
            : t("values.notProvided");
          return <tr key={team.id}><td><input type="checkbox" aria-label={t("teams.selectTeam", { team: team.name })}
            disabled={team.status !== "approved"} checked={selection.has(team.id)} onChange={() => toggleTeam(team)} /></td>
            <td><Link className="admin-row-link" href={`/admin/teams/${slug}/${team.id}` as Route}><strong>{team.name}</strong></Link></td>
            <td><strong>{team.captainName}</strong><span>{team.captainEmail}</span></td><td>{t("values.memberCountPlain", { count: team.memberCount })}</td>
            {showAwarenessSource && <td>{awarenessSource}</td>}
            <td>{t(`values.admissionKind.${team.admissionKind}`)}{team.sourceRound ? ` · ${roundLabel(team.sourceRound)}` : ""}</td>
            {usesTracks && <><td>{team.preferenceStatus ? <span className={`preference-status preference-status-${team.preferenceStatus}`}>
              {t(`values.preferenceStatus.${team.preferenceStatus}`)}</span> : "—"}</td>
              <td>{team.preferences.length ? <ol className="admin-preference-list">{team.preferences.map((preference, index) =>
                <li key={preference.id}>{index + 1}{")"} {preference.name}</li>)}</ol> : "—"}</td>
              <td>{team.assignedTrack?.name ?? "—"}</td></>}
            <td><span className={`status-badge status-${team.status}`}>{t(`values.status.${team.status}`)}</span></td>
            <td><span className="elimination-badge" data-eliminated={team.isEliminated}>
              {t(`values.boolean.${team.isEliminated}`)}</span></td><td>{formatDate(team.createdAt, locale)}</td>
            <td><Link className="admin-view-link" href={`/admin/teams/${slug}/${team.id}` as Route}><ChevronRightIcon /></Link></td></tr>;
        })}</tbody>
      </table></CardContent></Card>
        <AdminPagination page={page} pageSize={teams.data.pageSize} total={teams.data.total} onChange={setPage} /></>}
    <ConfirmationDialog
      open={eliminationTarget !== null}
      onOpenChange={(open) => { if (!open) setEliminationTarget(null); }}
      title={eliminationTarget
        ? t("teams.elimination.markConfirmation.title", { count: selected.length })
        : t("teams.elimination.restoreConfirmation.title", { count: selected.length })}
      description={eliminationTarget
        ? t("teams.elimination.markConfirmation.description", { count: selected.length })
        : t("teams.elimination.restoreConfirmation.description", { count: selected.length })}
      confirmLabel={eliminationTarget
        ? t("teams.elimination.markConfirmation.confirm", { count: selected.length })
        : t("teams.elimination.restoreConfirmation.confirm", { count: selected.length })}
      cancelLabel={t("actions.cancel")}
      icon={eliminationTarget ? <BanIcon /> : <RotateCcwIcon />}
      tone={eliminationTarget ? "destructive" : "success"}
      onConfirm={runEliminationUpdate}
    />
  </>;
}
