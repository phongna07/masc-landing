"use client";

import { localize } from "@masc-landing/api/rounds";
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@masc-landing/ui/components/accordion";
import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import { ConfirmationDialog } from "@masc-landing/ui/components/confirmation-dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDownIcon, LogOutIcon, TriangleAlertIcon } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { trpc } from "@/utils/trpc";
import { Detail } from "./dashboard-parts";
import type { PublicRound, RegisteredMembership } from "./types";

export function TeamOverview({ membership, round }: { membership: RegisteredMembership; round: PublicRound }) {
  const queryClient = useQueryClient();
  const t = useTranslations("Dashboard");
  const format = useFormatter();
  const locale = useLocale();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const cvDownload = useMutation(trpc.registration.createMemberCvDownloadUrl.mutationOptions({
    onSuccess: ({ downloadUrl }) => window.location.assign(downloadUrl),
    onError: () => toast.error(t("registration.cv.downloadError")),
  }));
  const leave = useMutation(trpc.registration.leaveTeam.mutationOptions({
    onSuccess: async () => {
      toast.success(t("leaveTeam.success"));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: trpc.registration.current.queryKey({ round: round.id }) }),
        queryClient.invalidateQueries({ queryKey: trpc.registration.memberships.queryKey() }),
      ]);
    },
    onError: (error) => toast.error(t(error.message === "MEMBER_HAS_SUBMISSIONS" ? "leaveTeam.hasSubmissions" : "leaveTeam.error")),
  }));
  const team = membership.team;
  const captain = team.members.find((member) => member.isCaptain);
  const showContacts = team.members.some((member) => member.phone || member.facebookProfileUrl);
  const showCv = team.members.some((member) => member.hasCv);
  const fields = round.registrationPath?.form.customFields ?? [];
  const teamAnswers = Object.entries(team.answers);
  return <>
    {team.members.length < round.teamSizeMin && !round.isEnded && <p className="team-incomplete-notice" role="status">
      <TriangleAlertIcon aria-hidden="true" />{t("overview.incompleteTeam", { count: team.members.length, required: round.teamSizeMin })}
    </p>}
    <Accordion className="team-overview" value={detailsOpen ? ["registration-details"] : []}
      onValueChange={(value) => setDetailsOpen(value.includes("registration-details"))}>
      <AccordionItem className="team-overview-item" value="registration-details">
        <Card className="dashboard-card team-hero-card">
          <AccordionHeader className="team-hero-header">
            <AccordionTrigger className="team-hero-trigger">
              <span className="team-badges">
                <span className="role-badge">{t(`roles.${membership.role}`)}</span>
                <span className={`status-badge status-${team.status}`}>{t(`status.${team.status}`)}</span>
              </span>
              <span className="team-hero-copy">
                <span className="dashboard-card-index">01 / {t("overview.registration")}</span>
                <span className="team-hero-title">{team.name}</span>
                <span className="team-hero-description">
                  {membership.role === "captain" ? t("overview.captainMessage") : t("overview.memberMessage")}
                </span>
              </span>
              <span className="team-accordion-action">
                <span>{detailsOpen ? t("overview.hideDetails") : t("overview.showDetails")}</span>
                <ChevronDownIcon aria-hidden="true" />
              </span>
            </AccordionTrigger>
          </AccordionHeader>
        </Card>
        <AccordionPanel className="team-details-panel">
          <div className="team-details-panel-inner">
            <div className="overview-grid">
              <Card className="dashboard-card">
                <CardHeader><CardTitle>{t("overview.details")}</CardTitle></CardHeader>
                <CardContent className="detail-list">
                  <Detail label={t("fields.teamName")} value={team.name} />
                  <Detail label={t("overview.statusLabel")} value={t(`status.${team.status}`)} />
                  <Detail label={t("overview.teamSize")} value={t("overview.people", { count: team.members.length })} />
                  <Detail label={t("overview.admissionMethod")} value={t(`overview.admissionKinds.${team.admissionKind}`)} />
                  {teamAnswers.map(([key, value]) => <Detail key={key} value={value}
                    label={localize(fields.find((field) => field.key === key)?.label, locale) || key} />)}
                </CardContent>
              </Card>
              <Card className="dashboard-card">
                <CardHeader><CardTitle>{t("overview.captainContact")}</CardTitle></CardHeader>
                <CardContent className="detail-list">
                  <Detail label={t("fields.fullName")} value={captain?.fullName ?? "-"} />
                  <Detail label={t("fields.email")} value={captain?.email ?? "-"} />
                  <Detail label={t("fields.captainPhone")} value={team.captainPhone} />
                </CardContent>
              </Card>
            </div>
            <Card className="dashboard-card roster-card">
              <CardHeader><CardTitle>{t("overview.roster")}</CardTitle></CardHeader>
              <CardContent className="roster-list">
                <table className={`roster-table${showContacts ? " round-one-roster-table" : ""}`}>
                  <thead>
                    <tr>
                      <th scope="col" aria-label={t("overview.number")}>#</th>
                      <th scope="col">{t("fields.fullName")}</th>
                      <th scope="col">{t("fields.birthdate")}</th>
                      <th scope="col">{t("fields.university")}</th>
                      {showContacts && <>
                        <th scope="col">{t("fields.phone")}</th>
                        <th scope="col">{t("fields.facebookProfileUrl")}</th>
                      </>}
                      {showCv && <th scope="col">{t("fields.cv")}</th>}
                      <th scope="col">{t("fields.role")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {team.members.map((member, index) => (
                      <tr key={member.id}>
                        <td className="roster-index">{String(index + 1).padStart(2, "0")}</td>
                        <td><h3>{member.fullName}</h3><p>{member.email}</p></td>
                        <td><p>{format.dateTime(new Date(`${member.birthdate}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" })}</p></td>
                        <td><p>{member.universityName}</p></td>
                        {showContacts && <>
                          <td><p>{member.phone ?? "—"}</p></td>
                          <td>{member.facebookProfileUrl
                            ? <a className="facebook-profile-link" href={member.facebookProfileUrl} target="_blank"
                              rel="noopener noreferrer" title={member.facebookProfileUrl}>{member.facebookProfileUrl}</a>
                            : "—"}</td>
                        </>}
                        {showCv && <td>
                          {membership.role === "captain" && member.hasCv && <Button size="sm" variant="outline"
                            disabled={cvDownload.isPending} onClick={() => cvDownload.mutate({ memberId: member.id })}>{t("registration.cv.download")}</Button>}
                        </td>}
                        <td><span className={member.isCaptain ? "captain-tag" : "member-tag"}>
                          {t(member.isCaptain ? "roles.captain" : "roles.member")}
                        </span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
            {membership.role === "member" && !round.isEnded && <div className="leave-team">
              <p>{t("leaveTeam.description")}</p>
              <ConfirmationDialog
                trigger={<Button type="button" variant="outline" disabled={leave.isPending}><LogOutIcon aria-hidden="true" />{t("leaveTeam.button")}</Button>}
                title={t("leaveTeam.confirmTitle", { team: team.name })} description={t("leaveTeam.confirmDescription")}
                confirmLabel={t("leaveTeam.button")} cancelLabel={t("leaveTeam.cancel")} icon={<LogOutIcon />} tone="destructive"
                onConfirm={() => leave.mutate({ round: round.id })} />
            </div>}
          </div>
        </AccordionPanel>
      </AccordionItem>
    </Accordion>
  </>;
}
