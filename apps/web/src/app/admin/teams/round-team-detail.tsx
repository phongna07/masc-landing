"use client";

import { localize, type RoundId } from "@masc-landing/api/rounds";
import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import { ConfirmationDialog } from "@masc-landing/ui/components/confirmation-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, ArrowUpRightIcon, CheckIcon, DownloadIcon, EyeIcon, XIcon } from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";

import { useRoundLabel } from "@/hooks/use-round-label";
import { trpc } from "@/utils/trpc";
import { AdminEmpty, AdminError, AdminLoading, formatBirthdate, formatDate } from "../admin-state";
import { promotionTargets, useAdminRoundOptions } from "../use-round-options";
import { MemberDialog, RemoveMemberButton, RenameTeamButton } from "./roster-editor";

export default function RoundTeamDetail({ round, slug, teamId }: { round: RoundId; slug: string; teamId: string }) {
  const queryClient = useQueryClient();
  const t = useTranslations("Admin"); const locale = useLocale();
  const roundLabel = useRoundLabel();
  const roundOptions = useAdminRoundOptions();
  const config = roundOptions.data?.find((option) => option.id === round);
  const targets = promotionTargets(roundOptions.data, round).map((target) => target.id);
  const usesTracks = (config?.trackMode ?? "none") !== "none";
  const customFields = config?.registrationForm?.customFields ?? [];
  const input = { round, teamId };
  const team = useQuery(trpc.admin.getTeam.queryOptions(input));
  const update = useMutation(trpc.admin.updateTeamStatus.mutationOptions({ onSuccess: async () => {
    toast.success(t("teams.statusUpdateSuccess"));
    await Promise.all([queryClient.invalidateQueries({ queryKey: trpc.admin.getTeam.queryKey(input) }),
      queryClient.invalidateQueries({ queryKey: trpc.admin.listTeams.queryKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.admin.getTeamStats.queryKey({ round }) })]);
  }, onError: () => toast.error(t("teams.statusUpdateError")) }));
  const promote = useMutation(trpc.admin.promoteTeams.mutationOptions({ onSuccess: ({ results }) => {
    const result = results[0]; toast[result?.success ? "success" : "error"](result?.success ? t("teams.promotionSuccess") : t("teams.promotionError"),
      { description: result && !result.success && result.conflictingEmails.length ? t("teams.promotionConflicts", { emails: result.conflictingEmails.join(", ") }) : undefined });
  }, onError: () => toast.error(t("teams.promotionError")) }));
  const fileUrl = useMutation(trpc.admin.createTeamFileUrl.mutationOptions({ onSuccess: ({ url }) => window.open(url, "_blank", "noopener,noreferrer"),
    onError: () => toast.error(t("teams.cvError")) }));
  if (team.isPending) return <AdminLoading />;
  if (team.isLoadingError) return team.error.data?.code === "NOT_FOUND" ? <AdminEmpty title={t("detail.notFoundTitle")} description={t("detail.notFoundDescription")} />
    : <AdminError title={t("errors.loadTitle")} description={t("errors.detail")} retry={() => team.refetch()} retryLabel={t("actions.retry")} />;
  const decide = (status: "approved" | "rejected") => update.mutate({ ...input, status });
  const isApplication = team.data.admissionKind === "application";
  const captain = team.data.members.find((member) => member.isCaptain);
  const showContacts = team.data.members.some((member) => member.phone || member.facebookProfileUrl);
  const showFiles = team.data.members.some((member) => member.cv || member.proofs.length);
  const fieldLabel = (key: string) => localize(customFields.find((field) => field.key === key)?.label, locale) || key;
  return <><Link className="admin-back-link" href={`/admin/teams/${slug}` as Route}><ArrowLeftIcon />{t("actions.backToTeams")}</Link>
    <div className="admin-detail-heading"><div><p>{t("teams.roundTitle", { roundLabel: roundLabel(round) })}</p><h1>{team.data.name}</h1></div>
      <span className={`status-badge status-${team.data.status}`}>{t(`values.status.${team.data.status}`)}</span></div>
    <div className="admin-status-actions">
      <RenameTeamButton team={input} name={team.data.name} />
      {isApplication && <Button variant="outline" nativeButton={false}
        render={<Link href={`/admin/screening?round=${encodeURIComponent(round)}` as Route} />}>{t("teams.openScreening")}</Button>}
      {!isApplication && team.data.status !== "approved" && <ConfirmationDialog
        trigger={<Button disabled={update.isPending}><CheckIcon />{t("teams.approve")}</Button>}
        title={t("teams.confirmation.approved.title")}
        description={t("teams.confirmation.approved.description", { team: team.data.name })}
        confirmLabel={t("teams.confirmation.approved.confirm")}
        cancelLabel={t("actions.cancel")}
        icon={<CheckIcon />}
        tone="success"
        onConfirm={() => decide("approved")}
      />}
      {!isApplication && team.data.status !== "rejected" && <ConfirmationDialog
        trigger={<Button variant="destructive" disabled={update.isPending}><XIcon />{t("teams.reject")}</Button>}
        title={t("teams.confirmation.rejected.title")}
        description={t("teams.confirmation.rejected.description", { team: team.data.name })}
        confirmLabel={t("teams.confirmation.rejected.confirm")}
        cancelLabel={t("actions.cancel")}
        icon={<XIcon />}
        tone="destructive"
        onConfirm={() => decide("rejected")}
      />}
      {team.data.status === "approved" && !team.data.isEliminated && targets.map((targetRound) => <ConfirmationDialog
        key={targetRound}
        trigger={<Button variant="outline" disabled={promote.isPending}>{t("teams.promoteTo", { roundLabel: roundLabel(targetRound) })}</Button>}
        title={t("teams.promotionConfirmation.title", { count: 1, roundLabel: roundLabel(targetRound) })}
        description={t("teams.promotionConfirmation.description", { count: 1, roundLabel: roundLabel(targetRound) })}
        confirmLabel={t("teams.promotionConfirmation.confirm", { count: 1 })}
        cancelLabel={t("actions.cancel")}
        icon={<ArrowUpRightIcon />}
        onConfirm={() => promote.mutate({ sourceRound: round, targetRound, teamIds: [teamId] })}
      />)}
    </div>
    <div className="admin-detail-grid"><Card className="dashboard-card"><CardHeader><CardTitle>{t("detail.registration")}</CardTitle></CardHeader><CardContent className="detail-list">
      <Detail label={t("fields.created")} value={formatDate(team.data.createdAt, locale)} />
      <Detail label={t("fields.members")} value={t("values.memberCountPlain", { count: team.data.members.length })} />
      <Detail label={t("fields.isEliminated")} value={t(`values.boolean.${team.data.isEliminated}`)} />
      <Detail label={t("teams.admissionMethod")} value={`${t(`values.admissionKind.${team.data.admissionKind}`)}${team.data.sourceRound
        ? ` · ${roundLabel(team.data.sourceRound)}${team.data.sourceTeamName ? ` (${team.data.sourceTeamName})` : ""}` : ""}`} />
      {team.data.awarenessSource && <Detail label={t("fields.awarenessSource")} value={`${t(`values.awarenessSource.${team.data.awarenessSource}`)}${team.data.awarenessSourceDetail ? ` — ${team.data.awarenessSourceDetail}` : ""}`} />}
      {usesTracks && <><Detail label={t("fields.preferenceStatus")} value={t(`values.preferenceStatus.${team.data.preferenceStatus}`)} />
        <Detail label={t("fields.preferences")} value={team.data.preferences.map((preference, index) => `${index + 1}. ${preference.name}`).join(" · ") || "—"} />
        <Detail label={t("fields.assignedTrack")} value={team.data.assignedTrack?.name ?? "—"} /></>}
      {Object.entries(team.data.answers).map(([key, value]) => <Detail key={key} label={fieldLabel(key)} value={value} />)}
      </CardContent></Card>
      <Card className="dashboard-card"><CardHeader><CardTitle>{t("detail.captainContact")}</CardTitle></CardHeader><CardContent className="detail-list">
        <Detail label={t("fields.name")} value={team.data.captainName ?? "—"} /><Detail label={t("fields.email")} value={team.data.captainEmail ?? "—"} /><Detail label={t("fields.phone")} value={team.data.captainPhone} />
        {captain?.facebookProfileUrl && <Detail label={t("fields.facebookProfile")} value={<FacebookLink url={captain.facebookProfileUrl} />} />}
      </CardContent></Card></div>
    <Card className="admin-table-card"><CardHeader><div className="admin-roster-heading"><CardTitle>{t("detail.roster")}</CardTitle>
      {config && team.data.members.length < config.teamSizeMax && <MemberDialog team={input} />}</div></CardHeader><CardContent className="admin-table-scroll"><table className="admin-table">
      <thead><tr><th>{t("fields.member")}</th><th>{t("fields.email")}</th><th>{t("fields.birthdate")}</th><th>{t("fields.university")}</th>
        {showContacts && <><th>{t("fields.phone")}</th><th>{t("fields.facebookProfile")}</th></>}<th>{t("fields.role")}</th>
        {showFiles && <th>{t("teams.files")}</th>}<th>{t("teams.roster.actions")}</th></tr></thead>
      <tbody>{team.data.members.map((member) => <tr key={member.id}><td><strong>{member.fullName}</strong>
        {Object.entries(member.answers).map(([key, value]) => <span key={key}>{fieldLabel(key)}: {value}</span>)}</td>
        <td>{member.email}</td><td>{formatBirthdate(member.birthdate, locale)}</td>
        <td>{member.universityName}</td>{showContacts && <><td>{member.phone ?? "—"}</td><td>{member.facebookProfileUrl
          ? <FacebookLink url={member.facebookProfileUrl} /> : "—"}</td></>}<td>{member.isCaptain && <span className="captain-tag">{t("values.captain")}</span>}</td>
        {showFiles && <td><div className="admin-status-actions">
          {member.cv && <><Button size="sm" variant="outline" onClick={() => fileUrl.mutate({ teamId, fileId: member.cv!.id, disposition: "inline" })}><EyeIcon />{t("teams.previewCv")}</Button>
            <Button size="sm" variant="outline" onClick={() => fileUrl.mutate({ teamId, fileId: member.cv!.id, disposition: "attachment" })}><DownloadIcon />{t("teams.downloadCv")}</Button></>}
          {member.proofs.map((proof) => <Button key={proof.id} size="sm" variant="ghost" title={proof.filename}
            onClick={() => fileUrl.mutate({ teamId, fileId: proof.id, disposition: "inline" })}><EyeIcon />{proof.filename}</Button>)}
        </div></td>}
        <td><div className="admin-status-actions"><MemberDialog key={JSON.stringify(member)} team={input} member={member} captainPhone={team.data.captainPhone} />
          {!member.isCaptain && <RemoveMemberButton team={input} member={member} />}</div></td></tr>)}</tbody>
    </table></CardContent></Card>
  </>;
}

function FacebookLink({ url }: { url: string }) {
  return <a className="facebook-profile-link" href={url} target="_blank" rel="noopener noreferrer" title={url}>{url}</a>;
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) { return <div><dt>{label}</dt><dd>{value}</dd></div>; }
