"use client";

import { ROUND_ONE_CV_PROOF_ACCEPT, roundOneCvProofFileInfo } from "@masc-landing/api/round-one-cv-proof-files";
import { Button } from "@masc-landing/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@masc-landing/ui/components/dialog";
import { Label } from "@masc-landing/ui/components/label";
import { FilePlus2Icon, FileTextIcon, Trash2Icon, XIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import FileInput from "@/components/file-input";
import { formatFileSize } from "@/lib/format-file-size";
import { proofFileIdentity } from "./registration-files";

export function ProofFilesDialog({ memberName, files, maxFileSize, maxPerMember, minMembers, disabled, error, proofMemberCount, proofMemberTotal,
  coverageError, coverageErrorId, showCoverageError = false, onChange }: {
  memberName: string;
  maxPerMember: number;
  minMembers: number;
  files: File[];
  maxFileSize: number;
  disabled: boolean;
  error?: string;
  proofMemberCount: number;
  proofMemberTotal: number;
  coverageError?: string;
  coverageErrorId: string;
  showCoverageError?: boolean;
  onChange: (files: File[]) => void;
}) {
  const t = useTranslations("Dashboard");
  const locale = useLocale();
  const inputId = useId();
  const coverageProgressId = useId();
  const [open, setOpen] = useState(false);
  const [selectionError, setSelectionError] = useState<string>();
  const addFiles = (selectedFiles: File[]) => {
    const existing = new Set(files.map(proofFileIdentity));
    const additions: File[] = [];
    let nextError: string | undefined;
    for (const file of selectedFiles) {
      if (existing.has(proofFileIdentity(file))) {
        nextError ??= t("registration.cvProofs.duplicate");
        continue;
      }
      if (!roundOneCvProofFileInfo(file.name, file.type)) {
        nextError ??= t("registration.cvProofs.fileType");
        continue;
      }
      if (file.size === 0) {
        nextError ??= t("registration.cvProofs.fileEmpty", { filename: file.name });
        continue;
      }
      if (file.size > maxFileSize) {
        nextError ??= t("registration.cvProofs.fileSizeNamed", {
          filename: file.name,
          maxSize: formatFileSize(maxFileSize, locale),
        });
        continue;
      }
      if (files.length + additions.length >= maxPerMember) {
        nextError ??= t("registration.cvProofs.fileCount", { count: maxPerMember });
        continue;
      }
      existing.add(proofFileIdentity(file));
      additions.push(file);
    }
    if (additions.length) onChange([...files, ...additions]);
    setSelectionError(nextError);
  };
  return <div className="cv-proof-manager">
    <Label id={`${inputId}-label`}>{t("registration.cvProofs.mainLabel")}</Label>
    <Button type="button" variant="outline" disabled={disabled} onClick={() => setOpen(true)}
      aria-invalid={!!coverageError || !!error}
      aria-describedby={`${inputId}-label ${coverageProgressId}${coverageError ? ` ${coverageErrorId}` : ""}${error ? ` ${inputId}-error` : ""}`}>
      <FilePlus2Icon aria-hidden="true" />{t("registration.cvProofs.manage")}
      <span className="cv-proof-count">{t("registration.cvProofs.selectedCount", { count: files.length })}</span>
    </Button>
    <span className="cv-proof-description">{t("registration.cvProofs.description", {
      required: minMembers,
      total: proofMemberTotal,
    })}</span>
    <span className="cv-proof-description" id={coverageProgressId}
      aria-live={showCoverageError ? "polite" : undefined}>
      {t("registration.cvProofs.coverageProgress", {
        count: proofMemberCount,
        required: minMembers,
      })}
    </span>
    {showCoverageError && coverageError &&
      <span className="field-error" id={coverageErrorId} role="alert">{coverageError}</span>}
    {error && <span className="field-error" id={`${inputId}-error`}>{error}</span>}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="cv-proof-dialog">
        <DialogHeader>
          <DialogTitle>{t("registration.cvProofs.dialogTitle", { name: memberName })}</DialogTitle>
          <DialogDescription>{t("registration.cvProofs.dialogDescription", {
            count: maxPerMember,
            maxSize: formatFileSize(maxFileSize, locale),
          })}</DialogDescription>
        </DialogHeader>
        <DialogClose className="cv-proof-dialog-close"
          render={<Button type="button" variant="ghost" size="icon" aria-label={t("actions.close")} />}>
          <XIcon aria-hidden="true" />
        </DialogClose>
        <div className="cv-proof-dialog-picker">
          <Label htmlFor={inputId}>{t("registration.cvProofs.addFiles")}</Label>
          <FileInput id={inputId} accept={ROUND_ONE_CV_PROOF_ACCEPT}
            multiple disabled={disabled || files.length >= maxPerMember}
            onChange={(event) => {
              addFiles(Array.from(event.target.files ?? []));
              event.currentTarget.value = "";
            }} />
        </div>
        {selectionError && <p className="field-error cv-proof-dialog-error" role="alert">{selectionError}</p>}
        {files.length ? <ul className="cv-proof-file-list">
          {files.map((file) => <li key={proofFileIdentity(file)}>
            <FileTextIcon aria-hidden="true" />
            <span><strong>{file.name}</strong><small>{formatFileSize(file.size, locale)}</small></span>
            <Button type="button" variant="ghost" size="icon" disabled={disabled}
              aria-label={t("registration.cvProofs.removeFile", { filename: file.name })}
              onClick={() => {
                onChange(files.filter((item) => proofFileIdentity(item) !== proofFileIdentity(file)));
                setSelectionError(undefined);
              }}><Trash2Icon aria-hidden="true" /></Button>
          </li>)}
        </ul> : <p className="cv-proof-empty">{t("registration.cvProofs.empty")}</p>}
        <p className="cv-proof-dialog-count" aria-live="polite">
          {t("registration.cvProofs.dialogCount", {
            count: files.length,
            max: maxPerMember,
          })}
        </p>
        <DialogFooter>
          <DialogClose render={<Button type="button" disabled={disabled} />}>{t("registration.cvProofs.done")}</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
