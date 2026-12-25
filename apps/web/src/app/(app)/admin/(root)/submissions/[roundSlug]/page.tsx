"use client";

import { localize } from "@masc-landing/api/rounds";
import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent } from "@masc-landing/ui/components/card";
import { ConfirmationDialog } from "@masc-landing/ui/components/confirmation-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, ChevronRightIcon, FileSpreadsheetIcon, SendIcon } from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import { notFound, useParams, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { useRoundBySlug, useRoundLabel } from "@/hooks/use-round-label";
import { useAdminRoundOptions } from "@/app/(app)/admin/use-round-options";
import { trpc } from "@/utils/trpc";
import { AdminEmpty, AdminError, AdminHeading, AdminLoading, formatDate } from "@/app/(app)/admin/admin-state";
import { RoundPdfExport } from "./round-pdf-export";
import { exportRoundSubmissionsToExcel } from "./round-submission-excel-export";

export default function AdminRoundPage() {
  const queryClient = useQueryClient();
  const { roundSlug } = useParams<{ roundSlug: string }>();
  const summary = useRoundBySlug(roundSlug); if (!summary) notFound();
  const round = summary.id;
  const t = useTranslations("Admin"); const locale = useLocale();
  const router = useRouter(); const searchParams = useSearchParams();
  const roundOptions = useAdminRoundOptions();
  const deliverables = roundOptions.data?.find((option) => option.id === round)?.deliverables ?? [];
  const deliverable = deliverables.find((item) => item.id === searchParams.get("deliverable")) ?? deliverables[0];
  const deliverableId = deliverable?.id ?? "";
  const baseLabel = useRoundLabel()(round);
  const roundLabel = deliverables.length > 1 && deliverable ? `${baseLabel} · ${localize(deliverable.name, locale)}` : baseLabel;
  const [isExporting, setIsExporting] = useState(false);
  const input = { deliverableId };
  const submissions = useQuery({ ...trpc.admin.listRoundSubmissions.queryOptions(input), enabled: !!deliverableId });
  const draftedFeedbackCount = submissions.data?.filter((submission) => submission.feedbackDrafted).length ?? 0;
  const publishAllFeedback = useMutation(trpc.admin.publishAllRoundFeedbackDrafts.mutationOptions({
    onSuccess: async ({ publishedCount }) => {
      toast.success(t("round.bulkFeedback.success", { count: publishedCount }));
      await queryClient.invalidateQueries({ queryKey: trpc.admin.listRoundSubmissions.queryKey(input) });
    },
    onError: () => toast.error(t("round.bulkFeedback.error")),
  }));
  const submissionCount = submissions.data
    ? t("round.submissionCount", { count: submissions.data.length })
    : undefined;
  const runExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const exportedSubmissions = await queryClient.fetchQuery({
        ...trpc.admin.listRoundSubmissions.queryOptions(input),
        staleTime: 0,
      });
      await exportRoundSubmissionsToExcel(roundLabel, exportedSubmissions);
      toast.success(t("round.excelExport.exportSuccess", { count: exportedSubmissions.length }));
    } catch {
      toast.error(t("round.excelExport.exportError"));
    } finally {
      setIsExporting(false);
    }
  };
  return <><Link className="admin-back-link" href="/admin/submissions"><ArrowLeftIcon />{t("submissions.backToRounds")}</Link>
    <AdminHeading eyebrow={t("eyebrow")} title={t("round.title", { roundLabel })}
    description={t("round.description", { roundLabel })} badge={submissionCount} />
    {deliverables.length > 1 && <div className="admin-status-actions admin-status-filter" role="group" aria-label={t("round.deliverablePicker")}>
      {deliverables.map((item) => <Button key={item.id} size="sm" variant="ghost" aria-pressed={item.id === deliverableId}
        className="admin-status-filter-button" onClick={() => router.replace(`/admin/submissions/${roundSlug}?deliverable=${encodeURIComponent(item.id)}` as Route)}>
        {localize(item.name, locale)}</Button>)}
    </div>}
    {roundOptions.isPending ? <AdminLoading /> : !deliverable ? <AdminEmpty title={t("round.noDeliverablesTitle")} description={t("round.noDeliverablesDescription")} /> : <>
    <RoundPdfExport deliverableId={deliverableId} disabled={!submissions.data?.length} />
    <div className="admin-team-toolbar"><div className="admin-status-actions admin-team-actions">
      <Button aria-busy={isExporting} disabled={submissions.isPending || !submissions.data?.length || isExporting}
        variant="outline" onClick={runExport}>
        <FileSpreadsheetIcon />{t(isExporting ? "round.excelExport.exportingExcel" : "round.excelExport.exportExcel")}
      </Button>
      <ConfirmationDialog
        trigger={<Button aria-busy={publishAllFeedback.isPending}
          disabled={submissions.isPending || draftedFeedbackCount === 0 || publishAllFeedback.isPending}>
          <SendIcon />{t(publishAllFeedback.isPending ? "round.bulkFeedback.publishing" : "round.bulkFeedback.publishAll")}
        </Button>}
        title={t("round.bulkFeedback.confirmationTitle")}
        description={t("round.bulkFeedback.confirmationDescription", { count: draftedFeedbackCount, roundLabel })}
        confirmLabel={t("round.bulkFeedback.confirm", { count: draftedFeedbackCount })}
        cancelLabel={t("round.bulkFeedback.cancel")}
        icon={<SendIcon />}
        tone="success"
        onConfirm={() => publishAllFeedback.mutate(input)}
      />
    </div></div>
    {submissions.isPending ? <AdminLoading /> : submissions.isLoadingError ? <AdminError title={t("errors.loadTitle")} description={t("errors.round")} retry={() => submissions.refetch()} retryLabel={t("actions.retry")} />
    : submissions.data.length === 0 ? <AdminEmpty title={t("round.emptyTitle", { roundLabel })} description={t("round.emptyDescription")} />
    : <Card className="admin-table-card"><CardContent className="admin-table-scroll"><table className="admin-table admin-round-table">
      <thead><tr><th>{t("fields.team")}</th><th>{t("fields.captain")}</th><th>{t("fields.file")}</th><th>{t("fields.size")}</th><th>{t("fields.submitted")}</th><th><span className="sr-only">{t("actions.view")}</span></th></tr></thead>
      <tbody>{submissions.data.map((submission) => <tr key={submission.id}><td><Link className="admin-row-link" href={`/admin/submissions/${roundSlug}/${submission.id}` as Route}><strong>{submission.team.name}</strong><span>{t(`values.status.${submission.team.status}`)}</span></Link></td>
        <td><strong>{submission.team.captainName}</strong><span>{submission.team.captainEmail}</span></td><td><strong>{submission.originalFilename}</strong><span>{submission.mimeType}</span></td>
        <td>{formatBytes(submission.fileSize, locale)}</td><td>{formatDate(submission.updatedAt, locale)}</td><td><Link className="admin-view-link" href={`/admin/submissions/${roundSlug}/${submission.id}` as Route} aria-label={t("actions.viewSubmission", { team: submission.team.name })}><ChevronRightIcon /></Link></td></tr>)}</tbody>
    </table></CardContent></Card>}
    </>}
    <Button className="admin-mobile-back" variant="outline" nativeButton={false} render={<Link href="/admin/submissions" />}>
      <ArrowLeftIcon />{t("submissions.backToRounds")}</Button></>;
}
function formatBytes(bytes: number, locale: string) { if (bytes < 1024) return `${bytes} B`; const units = ["KB", "MB", "GB"]; const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length); return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(bytes / 1024 ** exponent)} ${units[exponent - 1]}`; }
