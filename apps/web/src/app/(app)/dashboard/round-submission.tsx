"use client";

import { localize, submissionAccept, submissionFileType, submissionFileTypes, type LocalizedText, type RoundId } from "@masc-landing/api/rounds";
import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import { Input } from "@masc-landing/ui/components/input";
import { Label } from "@masc-landing/ui/components/label";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, Clock3Icon, DownloadIcon, FileTextIcon, MessageSquareQuoteIcon, RefreshCwIcon, UploadIcon } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";

import FileInput from "@/components/file-input";
import UploadProgress from "@/components/upload-progress";
import { useRoundLabel } from "@/hooks/use-round-label";
import { uploadFile } from "@/lib/upload-file";
import { trpc } from "@/utils/trpc";

export default function RoundSubmission({ round, deliverable, showDeliverableName, sectionNumber = "01" }: {
  round: RoundId;
  deliverable: { id: string; name: LocalizedText };
  showDeliverableName: boolean;
  sectionNumber?: string;
}) {
  const queryClient = useQueryClient();
  const t = useTranslations("Dashboard"); const format = useFormatter(); const locale = useLocale();
  const roundName = useRoundLabel()(round);
  const roundLabel = showDeliverableName ? `${roundName} · ${localize(deliverable.name, locale)}` : roundName;
  const input = { deliverableId: deliverable.id };
  const submission = useQuery(trpc.roundSubmission.current.queryOptions(input));
  const [description, setDescription] = useState(""); const [file, setFile] = useState<File | null>(null);
  const [editing, setEditing] = useState(false); const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const createUploadUrl = useMutation(trpc.roundSubmission.createUploadUrl.mutationOptions());
  const finalize = useMutation(trpc.roundSubmission.finalize.mutationOptions({ onSuccess: async () => {
    toast.success(t("round.success", { roundLabel })); setEditing(false); setFile(null);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.roundSubmission.current.queryKey(input) }),
      queryClient.invalidateQueries({ queryKey: trpc.roundSubmission.statuses.queryKey() }),
    ]);
  }}));
  const download = useMutation(trpc.roundSubmission.createDownloadUrl.mutationOptions({
    onSuccess: ({ downloadUrl }) => window.location.assign(downloadUrl), onError: () => toast.error(t("round.errors.download")),
  }));
  const preview = useMutation(trpc.roundSubmission.createPreviewUrl.mutationOptions());
  const previewedSubmission = useRef<string | null>(null);
  const existing = submission.data?.submission ?? null;
  const isOpen = submission.data?.isSubmissionOpen ?? false;
  const trackSubmissionClosed = submission.data?.submissionClosedReason === "TRACK_SUBMISSION_CLOSED";
  const attemptsUsed = submission.data?.attemptsUsed ?? 0;
  const maxAttempts = submission.data?.maxAttempts ?? 1;
  const maxFileSize = submission.data?.maxFileSize ?? 0;
  const acceptedFileTypes = submission.data?.acceptedFileTypes ?? [];
  const canSubmit = submission.data?.canSubmit ?? false;
  const showForm = canSubmit && (!existing || editing);
  const status = existing && !showForm
    ? attemptsUsed >= maxAttempts ? "limit" : "submitted"
    : !isOpen ? "unavailable" : "open";
  const statusTitle = status === "submitted"
    ? t("round.submittedTitle", { roundLabel })
    : status === "limit"
      ? t("round.limitTitle", { roundLabel })
    : status === "unavailable"
      ? t(trackSubmissionClosed ? "round.trackUnavailableTitle" : "round.unavailableTitle", { roundLabel })
      : t(existing ? "round.replaceTitle" : "round.openTitle", { roundLabel });
  const statusDescription = status === "submitted"
    ? t("round.submittedAt", { date: format.dateTime(new Date(existing!.updatedAt), { dateStyle: "medium", timeStyle: "short" }) })
    : status === "limit"
      ? t("round.limitDescription", { max: maxAttempts })
    : status === "unavailable"
      ? t(trackSubmissionClosed ? "round.trackUnavailableDescription" : "round.unavailableDescription")
      : t(existing ? "round.replaceDescription" : "round.openDescription");

  const previewKey = existing ? `${existing.attemptNumber}:${String(existing.updatedAt)}` : null;
  useEffect(() => {
    if (!previewKey || existing?.mimeType !== "application/pdf" || showForm || previewedSubmission.current === previewKey) return;
    previewedSubmission.current = previewKey;
    preview.mutate(input);
  }, [previewKey, existing?.mimeType, showForm, deliverable.id, preview.mutate]);
  if (submission.isPending) return <StateCard loading />;
  if (submission.isLoadingError) return <StateCard title={t("round.errors.loadTitle", { roundLabel })} description={t("round.errors.load")} retry={() => submission.refetch()} />;

  const chooseFile = (selected: File | null) => {
    setFile(selected);
    if (!selected) return setError(null);
    if (!submissionFileType(selected.name, acceptedFileTypes)) {
      return setError(t("round.errors.fileType", { types: formatFileTypes(acceptedFileTypes) }));
    }
    if (selected.size === 0) return setError(t("round.errors.fileEmpty"));
    if (selected.size > maxFileSize) {
      return setError(t("round.errors.fileSize", { maxSize: formatUploadLimit(maxFileSize) }));
    }
    setError(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setError(null); const cleanDescription = description.trim();
    if (cleanDescription.length > 5000) return setError(t("round.errors.descriptionLength"));
    if (!file) return setError(t("round.errors.fileRequired"));
    const fileType = submissionFileType(file.name, acceptedFileTypes);
    if (!fileType) return setError(t("round.errors.fileType", { types: formatFileTypes(acceptedFileTypes) }));
    if (file.size === 0) return setError(t("round.errors.fileEmpty"));
    if (file.size > maxFileSize) {
      return setError(t("round.errors.fileSize", { maxSize: formatUploadLimit(maxFileSize) }));
    }
    const mimeType = submissionFileTypes[fileType];
    const metadata = { ...input, filename: file.name, mimeType, fileSize: file.size };
    setIsSubmitting(true);
    try {
      const upload = await createUploadUrl.mutateAsync(metadata);
      setProgress(0);
      await uploadFile(upload.uploadUrl, file, mimeType, (sent) => setProgress(sent / file.size));
      setProgress(null);
      await finalize.mutateAsync({ ...metadata, uploadId: upload.uploadId, description: cleanDescription });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      if (message === "FILE_TOO_LARGE") {
        const latest = await submission.refetch();
        setError(t("round.errors.fileSize", { maxSize: formatUploadLimit(latest.data?.maxFileSize ?? maxFileSize) }));
      } else if (message === "FILE_EMPTY") {
        setError(t("round.errors.fileEmpty"));
      } else if (message === "ATTEMPT_LIMIT_REACHED" || message === "SUBMISSION_CONFLICT") {
        await submission.refetch();
        setEditing(false);
        toast.error(t(message === "ATTEMPT_LIMIT_REACHED" ? "round.errors.limit" : "round.errors.conflict", { max: maxAttempts }));
      } else setError(t("round.errors.submit"));
    } finally {
      setIsSubmitting(false);
      setProgress(null);
    }
  };

  return <div className="round-panel">
    <Card className={`dashboard-card round-status-card round-status-${status}`}>
      <CardHeader className="round-status-header"><p className="dashboard-card-index">{sectionNumber} / {t("tabs.round", { roundLabel })}</p>
        <div className="round-status-heading"><span className="round-status-icon" aria-hidden="true">{status === "submitted" ? <CheckCircle2Icon /> : <Clock3Icon />}</span>
          <div><CardTitle>{statusTitle}</CardTitle><p>{statusDescription}</p></div></div>
        <div className="round-status-actions"><p className="round-attempts">{t("round.attemptsUsed", { used: attemptsUsed, max: maxAttempts })}</p>
          {status === "submitted" && canSubmit && <Button variant="outline" onClick={() => { setDescription(existing!.description); setEditing(true); }}>{t("round.replace")}</Button>}</div>
      </CardHeader>
    {existing && !showForm && <CardContent className="submission-details">
      {!isOpen && <p className="round-submission-closed-note">{t(trackSubmissionClosed
        ? "round.trackUnavailableDescription" : "round.unavailableDescription")}</p>}
      <div className="submission-description"><strong className="submission-label">{t("round.descriptionLabel")}</strong><p>{existing.description || t("round.noQuestionProvided")}</p></div>
      <div className="submission-file"><FileTextIcon aria-hidden="true" /><div><strong>{existing.originalFilename}</strong><span>{formatBytes(existing.fileSize)}</span></div>
        <Button variant="outline" disabled={download.isPending} onClick={() => download.mutate(input)}><DownloadIcon aria-hidden="true" />{t("round.download")}</Button></div>
      {existing.feedback && <section className="participant-feedback" aria-labelledby={`deliverable-${deliverable.id}-feedback-title`}>
        <div className="participant-feedback-copy"><div className="participant-feedback-heading"><MessageSquareQuoteIcon aria-hidden="true" /><Label id={`deliverable-${deliverable.id}-feedback-title`}>{t("round.feedbackTitle")}</Label></div><p>{existing.feedback}</p></div>
      </section>}
      {existing.mimeType === "application/pdf" && preview.data?.previewUrl && <div className="submission-preview"><strong className="submission-label">{t("round.previewLabel")}</strong><iframe src={preview.data.previewUrl} title={t("round.previewTitle", { filename: existing.originalFilename })} /></div>}
    </CardContent>}
    {showForm && <form onSubmit={submit} className="round-submission-form" noValidate>
      <CardContent className="round-submission-fields"><Field id={`submission-file-${deliverable.id}`} label={t("round.fileLabel")}><FileInput id={`submission-file-${deliverable.id}`} selectedFileName={file ? `${file.name} · ${formatBytes(file.size)}` : null} accept={submissionAccept(acceptedFileTypes)} onChange={(event) => chooseFile(event.target.files?.[0] ?? null)} /><span className="field-hint">{t("round.fileHint", { maxSize: formatUploadLimit(maxFileSize), types: formatFileTypes(acceptedFileTypes) })}</span></Field>
      <Field id={`submission-question-${deliverable.id}`} label={t("round.descriptionLabel")}><Input id={`submission-question-${deliverable.id}`} className="submission-question-input" type="text" value={description} maxLength={5000} onChange={(event) => setDescription(event.target.value)} /><span className="field-hint">{t("round.characters", { count: description.length })}</span></Field></CardContent>
      {error && <p className="form-error" role="alert">{error}</p>}{progress !== null && <CardContent><UploadProgress value={progress} /></CardContent>}<div className="registration-submit">{editing ? <Button type="button" variant="outline" onClick={() => { setEditing(false); setError(null); }}>{t("round.cancel")}</Button> : <span />}
      <Button type="submit" size="lg" disabled={isSubmitting} aria-busy={isSubmitting}><UploadIcon aria-hidden="true" />{isSubmitting ? t("round.uploading") : t("round.submit", { roundLabel })}</Button></div></form>}
    </Card>
  </div>;
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) { return <div className="dashboard-field field-full"><Label htmlFor={id}>{label}</Label>{children}</div>; }
function formatBytes(bytes: number) { return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KiB` : `${(bytes / 1024 / 1024).toFixed(1)} MiB`; }
function formatUploadLimit(bytes: number) { return `${Math.round(bytes / 1024 / 1024 * 10) / 10} MiB`; }
function formatFileTypes(types: readonly string[]) { return types.map((type) => type.toUpperCase()).join(", "); }
function StateCard({ loading, title, description, retry }: { loading?: boolean; title?: string; description?: string; retry?: () => void }) {
  const t = useTranslations("Dashboard");
  return <Card className="dashboard-state-card"><CardHeader><CardTitle>{loading ? t("actions.loading") : title}</CardTitle></CardHeader>{description && <CardContent><p>{description}</p>{retry && <Button onClick={retry}><RefreshCwIcon aria-hidden="true" />{t("actions.retry")}</Button>}</CardContent>}</Card>;
}
