"use client";

import { getEligibleBirthdateRange, isEligibleBirthdate } from "@masc-landing/api/registration";
import {
  type AwarenessSource,
  awarenessSources,
  awarenessSourcesRequiringDetail,
  containsEmoji,
  normalizeFacebookProfileUrl,
} from "@masc-landing/api/registration-schema";
import { countRoundOneCvProofMembers, roundOneCvProofFileInfo } from "@masc-landing/api/round-one-cv-proof-files";
import { type CustomField, localize } from "@masc-landing/api/rounds";
import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import { Input } from "@masc-landing/ui/components/input";
import { Label } from "@masc-landing/ui/components/label";
import { Textarea } from "@masc-landing/ui/components/textarea";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";

import FileInput from "@/components/file-input";
import UploadProgress from "@/components/upload-progress";
import { uploadFile as sendFile } from "@/lib/upload-file";
import { useRegistrationDraft, useSaveRegistrationDraft } from "@/lib/registration-draft";
import { trpc } from "@/utils/trpc";
import { formatFileSize } from "@/lib/format-file-size";
import { Field } from "./dashboard-parts";
import { ProofFilesDialog } from "./proof-files-dialog";
import {
  RegistrationFileUploadError,
  type RegistrationUploadKind,
  mapWithConcurrency,
  proofFileIdentity,
  selectedFileLabel,
  uploadFileFailure,
  withRegistrationFileContext,
} from "./registration-files";
import { PreferenceSelects } from "./round-track-card";
import type { PublicRound, RegistrationPath, Session } from "./types";

type Teammate = {
  id: string;
  fullName: string;
  email: string;
  birthdate: string;
  universityName: string;
  phone: string;
  facebookProfileUrl: string;
  answers: Record<string, string>;
};
type RegistrationDraft = {
  teamName: string;
  captainFullName: string;
  captainBirthdate: string;
  captainPhone: string;
  captainFacebookProfileUrl: string;
  captainUniversityName: string;
  captainAnswers: Record<string, string>;
  teamAnswers: Record<string, string>;
  awarenessSource: AwarenessSource | "";
  awarenessSourceDetail: string;
  teammates: Omit<Teammate, "id">[];
  preferenceIds: string[];
};
type FormErrors = Record<string, string>;

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const gmailDomain = "@gmail.com";
let teammateSequence = 0;
const emptyTeammate = (): Teammate => ({
  id: `member-${teammateSequence += 1}`,
  fullName: "",
  email: "",
  birthdate: "",
  universityName: "",
  phone: "",
  facebookProfileUrl: "",
  answers: {},
});

export function RegistrationForm({ session, round, path, maxCvFileSize }: {
  session: Session;
  round: PublicRound;
  path: RegistrationPath;
  maxCvFileSize: number;
}) {
  const queryClient = useQueryClient();
  const t = useTranslations("Dashboard");
  const locale = useLocale();
  const { form } = path;
  const collectsMemberPhone = form.memberPhone !== "off";
  const collectsFacebook = form.memberFacebook !== "off";
  const collectsPreferences = form.preferences && round.trackMode === "ranked_preferences";
  const teamFields = form.customFields.filter((field) => field.scope === "team");
  const memberFields = form.customFields.filter((field) => field.scope === "member");
  const { restored, clear: clearDraft, key: draftKey } = useRegistrationDraft<RegistrationDraft>(session.user.id, round.id);
  const [teamName, setTeamName] = useState(restored?.teamName ?? "");
  const [captainFullName, setCaptainFullName] = useState(restored?.captainFullName ?? session.user.name);
  const captainEmail = session.user.email;
  const [captainBirthdate, setCaptainBirthdate] = useState(restored?.captainBirthdate ?? "");
  const [captainPhone, setCaptainPhone] = useState(restored?.captainPhone ?? "");
  const [captainFacebookProfileUrl, setCaptainFacebookProfileUrl] = useState(restored?.captainFacebookProfileUrl ?? "");
  const [captainUniversityName, setCaptainUniversityName] = useState(restored?.captainUniversityName ?? "");
  const [captainAnswers, setCaptainAnswers] = useState<Record<string, string>>(restored?.captainAnswers ?? {});
  const [teamAnswers, setTeamAnswers] = useState<Record<string, string>>(restored?.teamAnswers ?? {});
  const [awarenessSource, setAwarenessSource] = useState<AwarenessSource | "">(restored?.awarenessSource ?? "");
  const [awarenessSourceDetail, setAwarenessSourceDetail] = useState(restored?.awarenessSourceDetail ?? "");
  const [teammates, setTeammates] = useState<Teammate[]>(
    () => {
      const saved = restored?.teammates ?? [];
      const count = Math.min(round.teamSizeMax, Math.max(round.teamSizeMin, saved.length + 1)) - 1;
      return Array.from({ length: count }, (_, index) => ({ ...emptyTeammate(), ...saved[index] }));
    },
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [showValidationWarning, setShowValidationWarning] = useState(false);
  const [cvFiles, setCvFiles] = useState<(File | null)[]>(() => Array.from({ length: teammates.length + 1 }, () => null));
  const [proofFiles, setProofFiles] = useState<File[][]>(() => Array.from({ length: teammates.length + 1 }, () => []));
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [preferenceIds, setPreferenceIds] = useState(() => Array.from({ length: round.preferenceCount }, (_, index) => {
    const saved = restored?.preferenceIds?.[index];
    return round.tracks.some((track) => track.id === saved) ? saved! : "";
  }));
  const proofCoverageErrorId = useId();
  const birthdateRange = getEligibleBirthdateRange();
  const proofMemberCount = countRoundOneCvProofMembers(proofFiles);
  const teamSize = teammates.length + 1;
  const minProofMembers = Math.min(form.proofs.minMembers, teamSize);

  const register = useMutation(trpc.registration.register.mutationOptions({
    onSuccess: async () => {
      clearDraft();
      toast.success(t("success.created"));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: trpc.registration.current.queryKey({ round: round.id }) }),
        queryClient.invalidateQueries({ queryKey: trpc.registration.memberships.queryKey() }),
      ]);
    },
  }));
  const createUploadUrl = useMutation(trpc.registration.createUploadUrl.mutationOptions());
  const isSubmitting = register.isPending || uploading;
  const draft: RegistrationDraft = {
    teamName, captainFullName, captainBirthdate, captainPhone, captainFacebookProfileUrl, captainUniversityName,
    captainAnswers, teamAnswers, awarenessSource, awarenessSourceDetail,
    teammates: teammates.map(({ id: _id, ...member }) => member), preferenceIds,
  };
  useSaveRegistrationDraft(draftKey, draft, cvFiles.some(Boolean) || proofFiles.some((files) => files.length > 0), register.isSuccess);
  const awarenessDetailRequired = form.awarenessSource && awarenessSource !== "" &&
    awarenessSourcesRequiringDetail.includes(awarenessSource);

  const cvFileError = (file: File | null) => {
    if (!file) return t("validation.required");
    if (!file.name.toLowerCase().endsWith(".pdf")) return t("registration.cv.fileType");
    if (file.size === 0) return t("registration.cv.fileEmpty", { filename: file.name });
    if (file.size > maxCvFileSize) {
      return t("registration.cv.fileSizeNamed", { filename: file.name, maxSize: formatFileSize(maxCvFileSize, locale) });
    }
    return undefined;
  };

  const updateCvFile = (index: number, file: File | null) => {
    setCvFiles((current) => current.map((item, fileIndex) => fileIndex === index ? file : item));
    setErrors((current) => {
      const next = { ...current };
      const error = cvFileError(file);
      delete next[`cvs.${index}`];
      delete next.form;
      if (error) next[`cvs.${index}`] = error;
      return next;
    });
  };

  const updateProofFiles = (memberIndex: number, files: File[]) => {
    const nextProofFiles = proofFiles.map((item, index) => index === memberIndex ? files : item);
    setProofFiles(nextProofFiles);
    setErrors((current) => {
      const next = { ...current };
      delete next[`proofs.${memberIndex}`];
      delete next.proofCoverage;
      delete next.form;
      if (showValidationWarning && countRoundOneCvProofMembers(nextProofFiles) < minProofMembers) {
        next.proofCoverage = t("registration.cvProofs.coverageError", { required: minProofMembers, total: nextProofFiles.length });
      }
      return next;
    });
  };

  const addTeammate = () => {
    setTeammates((current) => [...current, emptyTeammate()]);
    setCvFiles((current) => [...current, null]);
    setProofFiles((current) => [...current, []]);
  };
  const removeTeammate = (index: number) => {
    setTeammates((current) => current.filter((_, memberIndex) => memberIndex !== index));
    setCvFiles((current) => current.filter((_, fileIndex) => fileIndex !== index + 1));
    setProofFiles((current) => current.filter((_, fileIndex) => fileIndex !== index + 1));
    setErrors({});
  };

  const selectAwarenessSource = (source: AwarenessSource) => {
    setAwarenessSource(source);
    if (!awarenessSourcesRequiringDetail.includes(source)) setAwarenessSourceDetail("");
    setErrors((current) => {
      const { awarenessSource: _sourceError, awarenessSourceDetail: _detailError, ...remaining } = current;
      return remaining;
    });
  };

  const updateTeammate = <FieldName extends keyof Omit<Teammate, "id" | "answers">>(id: string, field: FieldName, value: Teammate[FieldName]) => {
    setTeammates((current) => current.map((member) => (member.id === id ? { ...member, [field]: value } : member)));
  };
  const updateTeammateAnswer = (id: string, key: string, value: string) => {
    setTeammates((current) => current.map((member) => (member.id === id
      ? { ...member, answers: { ...member.answers, [key]: value } } : member)));
  };

  const validate = () => {
    const next: FormErrors = {};
    const required = (key: string, value: string) => {
      if (!value.trim()) next[key] = t("validation.required");
    };
    const text = (key: string, value: string) => {
      required(key, value);
      if (containsEmoji(value)) next[key] = t("validation.emoji");
    };
    const phone = (key: string, value: string, requirement: "optional" | "required" | "off") => {
      if (requirement === "required") required(key, value);
      const digits = value.replace(/\D/g, "");
      if (value && (!/^\+?[0-9\s()-]+$/.test(value) || digits.length < 8 || digits.length > 15)) next[key] = t("validation.phone");
    };
    const facebook = (key: string, value: string) => {
      if (form.memberFacebook === "required") required(key, value);
      if (value && !normalizeFacebookProfileUrl(value)) next[key] = t("validation.facebookProfileUrl");
    };
    const custom = (prefix: string, fields: CustomField[], answers: Record<string, string>) => {
      for (const field of fields) {
        const key = `${prefix}.${field.key}`;
        const value = (answers[field.key] ?? "").trim();
        if (!value) {
          if (field.required) next[key] = t("validation.required");
          continue;
        }
        if (field.type === "url" && !/^https?:\/\/\S+$/i.test(value)) next[key] = t("validation.url");
      }
    };

    text("teamName", teamName);
    text("captainFullName", captainFullName);
    required("captainEmail", captainEmail);
    required("captainBirthdate", captainBirthdate);
    phone("captainPhone", captainPhone, "required");
    text("captainUniversityName", captainUniversityName);
    if (collectsFacebook) facebook("captainFacebookProfileUrl", captainFacebookProfileUrl);
    custom("teamAnswers", teamFields, teamAnswers);
    custom("captainAnswers", memberFields, captainAnswers);
    if (form.awarenessSource) {
      if (!awarenessSource) next.awarenessSource = t("validation.required");
      if (awarenessDetailRequired) {
        text("awarenessSourceDetail", awarenessSourceDetail);
        if (awarenessSourceDetail.length > 200) next.awarenessSourceDetail = t("validation.maxCharacters", { count: 200 });
      }
    }

    const normalizedCaptainEmail = captainEmail.trim().toLowerCase();
    if (captainEmail && !emailPattern.test(normalizedCaptainEmail)) next.captainEmail = t("validation.email");
    if (captainBirthdate && !isEligibleBirthdate(captainBirthdate)) next.captainBirthdate = t("validation.birthdate");
    const emails = [normalizedCaptainEmail];
    teammates.forEach((member, index) => {
      const prefix = `teammates.${index}`;
      text(`${prefix}.fullName`, member.fullName);
      required(`${prefix}.email`, member.email);
      required(`${prefix}.birthdate`, member.birthdate);
      text(`${prefix}.universityName`, member.universityName);
      if (collectsMemberPhone) phone(`${prefix}.phone`, member.phone, form.memberPhone);
      if (collectsFacebook) facebook(`${prefix}.facebookProfileUrl`, member.facebookProfileUrl);
      custom(`${prefix}.answers`, memberFields, member.answers);
      const email = member.email.trim().toLowerCase();
      if (member.email) {
        if (!emailPattern.test(email)) next[`${prefix}.email`] = t("validation.email");
        else if (form.gmailOnly && !email.endsWith(gmailDomain)) next[`${prefix}.email`] = t("validation.gmailEmail");
      }
      if (member.birthdate && !isEligibleBirthdate(member.birthdate)) next[`${prefix}.birthdate`] = t("validation.birthdate");
      emails.push(email);
    });

    if (emails.some((email, index) => email && emails.indexOf(email) !== index)) next.form = t("validation.duplicateEmail");
    if (form.cv) cvFiles.forEach((file, index) => {
      const error = cvFileError(file);
      if (error) next[`cvs.${index}`] = error;
    });
    if (form.proofs.enabled) {
      proofFiles.forEach((files, memberIndex) => {
        if (files.length > form.proofs.maxPerMember) {
          next[`proofs.${memberIndex}`] = t("registration.cvProofs.fileCount", { count: form.proofs.maxPerMember });
        } else if (new Set(files.map(proofFileIdentity)).size !== files.length) {
          next[`proofs.${memberIndex}`] = t("registration.cvProofs.duplicate");
        } else {
          for (const file of files) {
            if (!roundOneCvProofFileInfo(file.name, file.type)) {
              next[`proofs.${memberIndex}`] = t("registration.cvProofs.fileType");
              break;
            }
            if (file.size === 0) {
              next[`proofs.${memberIndex}`] = t("registration.cvProofs.fileEmpty", { filename: file.name });
              break;
            }
            if (file.size > maxCvFileSize) {
              next[`proofs.${memberIndex}`] = t("registration.cvProofs.fileSizeNamed", { filename: file.name, maxSize: formatFileSize(maxCvFileSize, locale) });
              break;
            }
          }
        }
      });
      if (proofMemberCount < minProofMembers) {
        next.proofCoverage = t("registration.cvProofs.coverageError", { required: minProofMembers, total: proofFiles.length });
      }
    }
    if (collectsPreferences && (preferenceIds.some((id) => !id) || new Set(preferenceIds).size !== preferenceIds.length)) {
      next.preferences = t("preferences.validation", { count: round.preferenceCount });
    }
    const isValid = Object.keys(next).length === 0;
    setErrors(next);
    setShowValidationWarning(!isValid);
    return isValid;
  };

  const uploadFile = async (memberIndex: number, kind: RegistrationUploadKind, file: File, onSent: (file: File, bytes: number) => void) => {
    const mimeType = kind === "cv" ? "application/pdf" : roundOneCvProofFileInfo(file.name, file.type)?.mimeType;
    if (!mimeType) throw new Error("UNSUPPORTED_FILE");
    const metadata = { filename: file.name, mimeType, fileSize: file.size };
    const signed = await withRegistrationFileContext(createUploadUrl.mutateAsync({ round: round.id, kind, ...metadata }),
      { kind, memberIndex, filename: file.name });
    await sendFile(signed.uploadUrl, file, mimeType, (bytes) => onSent(file, bytes));
    return { memberIndex, kind, uploadId: signed.uploadId, ...metadata };
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    register.reset();
    const formElement = event.currentTarget;
    if (!validate()) {
      // The errors are on the page by the next frame.
      requestAnimationFrame(() => {
        const invalid = formElement.querySelector<HTMLElement>(
          ':is(input, select, textarea, button)[aria-invalid="true"], fieldset[aria-invalid="true"] input');
        invalid?.focus({ preventScroll: true });
        invalid?.scrollIntoView({ block: "center" });
      });
      return;
    }
    setUploading(true);
    let uploadStage: RegistrationUploadKind | "finalize" = "cv";
    const allFiles = [...(form.cv ? cvFiles.flatMap((file) => file ?? []) : []), ...(form.proofs.enabled ? proofFiles.flat() : [])];
    const totalBytes = allFiles.reduce((sum, file) => sum + file.size, 0);
    const sentBytes = new Map<File, number>();
    const onSent = (file: File, bytes: number) => {
      sentBytes.set(file, bytes);
      setUploadProgress(Math.min(1, [...sentBytes.values()].reduce((sum, sent) => sum + sent, 0) / totalBytes));
    };
    if (allFiles.length) setUploadProgress(0);
    try {
      const cvUploads = form.cv
        ? await Promise.all(cvFiles.map((file, index) => uploadFile(index, "cv", file!, onSent)))
        : [];
      uploadStage = "proof";
      const selectedProofs = form.proofs.enabled
        ? proofFiles.flatMap((files, memberIndex) => files.map((file) => ({ memberIndex, file })))
        : [];
      const proofUploads = await mapWithConcurrency(selectedProofs, 4, ({ memberIndex, file }) => uploadFile(memberIndex, "proof", file, onSent));
      uploadStage = "finalize";
      setUploadProgress(null);
      await register.mutateAsync({
        round: round.id,
        teamName,
        captainFullName,
        captainBirthdate,
        captainPhone,
        captainUniversityName,
        captainFacebookProfileUrl: collectsFacebook ? captainFacebookProfileUrl : undefined,
        captainAnswers,
        awarenessSource: form.awarenessSource ? awarenessSource as AwarenessSource : undefined,
        awarenessSourceDetail: awarenessDetailRequired ? awarenessSourceDetail : undefined,
        teammates: teammates.map(({ id: _id, phone, facebookProfileUrl, ...member }) => ({
          ...member,
          phone: collectsMemberPhone ? phone : undefined,
          facebookProfileUrl: collectsFacebook ? facebookProfileUrl : undefined,
        })),
        teamAnswers,
        preferenceIds: collectsPreferences ? preferenceIds : [],
        files: [...cvUploads, ...proofUploads],
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      const fileFailure = cause instanceof RegistrationFileUploadError ? cause.reason : uploadFileFailure(cause);
      if (fileFailure) {
        register.reset();
        let currentLimit = maxCvFileSize;
        if (fileFailure === "FILE_TOO_LARGE") {
          try {
            const latest = await queryClient.fetchQuery(trpc.uploadLimits.queryOptions());
            currentLimit = latest.participantCv;
          } catch { /* Keep the limit shown when the form loaded. */ }
        }
        const fileErrors: FormErrors = {};
        const setFileError = (kind: RegistrationUploadKind, memberIndex: number, filename: string) => {
          const key = `${kind === "cv" ? "cvs" : "proofs"}.${memberIndex}`;
          fileErrors[key] = fileFailure === "FILE_EMPTY"
            ? t(kind === "cv" ? "registration.cv.fileEmpty" : "registration.cvProofs.fileEmpty", { filename })
            : t(kind === "cv" ? "registration.cv.fileSizeNamed" : "registration.cvProofs.fileSizeNamed", {
              filename, maxSize: formatFileSize(currentLimit, locale),
            });
        };
        if (cause instanceof RegistrationFileUploadError) setFileError(cause.kind, cause.memberIndex, cause.filename);
        setErrors((current) => {
          const next = { ...current, ...fileErrors };
          delete next.form;
          if (!Object.keys(fileErrors).length) {
            next.form = t(fileFailure === "FILE_TOO_LARGE" ? "registration.cv.fileSize" : "registration.cv.uploadError", {
              maxSize: formatFileSize(currentLimit, locale),
            });
          }
          return next;
        });
        setShowValidationWarning(true);
      } else if (message === "INSUFFICIENT_CV_PROOFS") {
        register.reset();
        setErrors((current) => ({
          ...current,
          proofCoverage: t("registration.cvProofs.coverageError", { required: minProofMembers, total: proofFiles.length }),
        }));
        setShowValidationWarning(true);
      } else if (uploadStage !== "finalize") {
        setErrors((current) => ({
          ...current,
          form: t(uploadStage === "proof" ? "registration.cvProofs.uploadError" : "registration.cv.uploadError"),
        }));
      }
    } finally { setUploading(false); setUploadProgress(null); }
  };

  const mutationError = register.error
    ? register.error.data?.code === "CONFLICT"
      ? t("errors.conflict")
      : register.error.message === "DUPLICATE_EMAILS"
        ? t("validation.duplicateEmail")
        : t("errors.create")
    : null;

  let section = 1;
  const nextSection = () => String(section += 1).padStart(2, "0");
  const customInput = (field: CustomField, id: string, value: string, onChange: (value: string) => void, error?: string) =>
    <Field key={field.key} label={`${localize(field.label, locale)}${field.required ? "" : ` (${t("registration.optional")})`}`}
      error={error} full={field.type === "textarea"}>
      {field.type === "select" ? <select id={id} className="preference-select" value={value} aria-invalid={!!error}
        onChange={(event) => onChange(event.target.value)}>
        <option value="">{t("registration.selectPlaceholder")}</option>
        {field.options.map((option) => <option key={option.value} value={option.value}>{localize(option.label, locale)}</option>)}
      </select> : field.type === "textarea" ? <Textarea id={id} rows={4} value={value} maxLength={5000}
        aria-invalid={!!error} onChange={(event) => onChange(event.target.value)} />
        : <Input id={id} type={field.type === "url" ? "url" : "text"} value={value} maxLength={500} aria-invalid={!!error}
          onChange={(event) => onChange(event.target.value)} />}
    </Field>;
  const memberFiles = (index: number, name: string) => (form.cv || form.proofs.enabled) && <div className="dashboard-field field-full">
    <div className="cv-proof-controls">
      {form.cv && <div>
        <Label htmlFor={`member-${index}-cv`}>{t("registration.cv.memberLabel", { name })}</Label>
        <FileInput id={`member-${index}-cv`} selectedFileName={selectedFileLabel(cvFiles[index], locale)} accept=".pdf,application/pdf"
          aria-invalid={!!errors[`cvs.${index}`]}
          aria-describedby={`member-${index}-cv-hint${errors[`cvs.${index}`] ? ` member-${index}-cv-error` : ""}`}
          onChange={(event) => updateCvFile(index, event.target.files?.[0] ?? null)} />
        <span className="field-hint" id={`member-${index}-cv-hint`}>{t("registration.cv.description", { maxSize: formatFileSize(maxCvFileSize, locale) })}</span>
      </div>}
      {form.proofs.enabled && <ProofFilesDialog memberName={name} files={proofFiles[index] ?? []}
        error={errors[`proofs.${index}`]} maxFileSize={maxCvFileSize} maxPerMember={form.proofs.maxPerMember}
        minMembers={minProofMembers} disabled={isSubmitting}
        proofMemberCount={proofMemberCount} proofMemberTotal={proofFiles.length}
        coverageError={errors.proofCoverage} coverageErrorId={proofCoverageErrorId}
        showCoverageError={index === 0} onChange={(files) => updateProofFiles(index, files)} />}
    </div>
    {errors[`cvs.${index}`] && <span className="field-error" id={`member-${index}-cv-error`}>{errors[`cvs.${index}`]}</span>}
  </div>;

  return (
    <form className="registration-form" onSubmit={submit} aria-label={t("registration.sectionLabel")} noValidate>
      <Card className="dashboard-card registration-intro">
        <CardHeader>
          <p className="dashboard-card-index">01 / {t("registration.section")}</p>
          <CardTitle>{t("registration.title")}</CardTitle>
          <p>{round.teamSizeMin === round.teamSizeMax
            ? t("registration.descriptionFixed", { count: round.teamSizeMin })
            : t("registration.descriptionRange", { min: round.teamSizeMin, max: round.teamSizeMax })}</p>
        </CardHeader>
        {restored && <CardContent>
          <p className="registration-draft-notice" role="status">
            {t(form.cv || form.proofs.enabled ? "registration.draftRestoredFiles" : "registration.draftRestored")}
          </p>
        </CardContent>}
      </Card>

      <Card className="dashboard-card">
        <CardHeader>
          <p className="dashboard-card-index">{nextSection()} / {t("registration.teamSection")}</p>
          <CardTitle>{t("registration.teamDetails")}</CardTitle>
        </CardHeader>
        <CardContent className="dashboard-fields">
          <Field label={t("fields.teamName")} error={errors.teamName}>
            <Input autoComplete="off" value={teamName} onChange={(event) => setTeamName(event.target.value)} aria-invalid={!!errors.teamName} />
          </Field>
          {!collectsMemberPhone && <Field label={t("fields.captainPhone")} error={errors.captainPhone}>
            <Input autoComplete="tel" type="tel" value={captainPhone} onChange={(event) => setCaptainPhone(event.target.value)} aria-invalid={!!errors.captainPhone} />
          </Field>}
          {teamFields.map((field) => customInput(field, `team-answer-${field.key}`, teamAnswers[field.key] ?? "",
            (value) => setTeamAnswers((current) => ({ ...current, [field.key]: value })), errors[`teamAnswers.${field.key}`]))}
        </CardContent>
      </Card>

      <Card className="dashboard-card">
        <CardHeader>
          <p className="dashboard-card-index">{nextSection()} / {t("registration.captainSection")}</p>
          <CardTitle>{t("registration.captainDetails")}</CardTitle>
        </CardHeader>
        <CardContent className="dashboard-fields">
          <Field label={t("fields.fullName")} error={errors.captainFullName}>
            <Input autoComplete="name" value={captainFullName} onChange={(event) => setCaptainFullName(event.target.value)} aria-invalid={!!errors.captainFullName} />
          </Field>
          <Field label={t("fields.email")} error={errors.captainEmail}>
            <Input autoComplete="email" type="email" value={captainEmail} readOnly aria-readonly="true" aria-invalid={!!errors.captainEmail} />
          </Field>
          <Field label={t("fields.birthdate")} error={errors.captainBirthdate}>
            <Input autoComplete="bday" type="date" min={birthdateRange.min} max={birthdateRange.max} value={captainBirthdate} onChange={(event) => setCaptainBirthdate(event.target.value)} aria-invalid={!!errors.captainBirthdate} />
          </Field>
          <Field label={t("fields.university")} error={errors.captainUniversityName}>
            <Input autoComplete="organization" value={captainUniversityName} onChange={(event) => setCaptainUniversityName(event.target.value)} aria-invalid={!!errors.captainUniversityName} />
          </Field>
          {collectsMemberPhone && <Field label={t("fields.phone")} error={errors.captainPhone}>
            <Input autoComplete="tel" type="tel" value={captainPhone} onChange={(event) => setCaptainPhone(event.target.value)} aria-invalid={!!errors.captainPhone} />
          </Field>}
          {collectsFacebook && <Field label={t("fields.facebookProfileUrl")} error={errors.captainFacebookProfileUrl}>
            <Input type="url" placeholder={t("fields.facebookProfilePlaceholder")} value={captainFacebookProfileUrl}
              onChange={(event) => setCaptainFacebookProfileUrl(event.target.value)} aria-invalid={!!errors.captainFacebookProfileUrl} />
          </Field>}
          {memberFields.map((field) => customInput(field, `captain-answer-${field.key}`, captainAnswers[field.key] ?? "",
            (value) => setCaptainAnswers((current) => ({ ...current, [field.key]: value })), errors[`captainAnswers.${field.key}`]))}
          {memberFiles(0, captainFullName || t("roles.captain"))}
        </CardContent>
      </Card>

      {round.teamSizeMax > 1 && <Card className="dashboard-card">
        <CardHeader className="roster-form-header">
          <div>
            <p className="dashboard-card-index">{nextSection()} / {t("registration.membersSection")}</p>
            <CardTitle>{t("registration.membersTitle")}</CardTitle>
          </div>
          {teamSize < round.teamSizeMax && <Button type="button" variant="outline" disabled={isSubmitting} onClick={addTeammate}>
            <PlusIcon aria-hidden="true" />{t("registration.addMember")}</Button>}
        </CardHeader>
        <CardContent className="teammate-list">
          <div className="registration-email-notice" role="note">
            <TriangleAlertIcon aria-hidden="true" />
            <p>{t("registration.memberEmailNotice")}</p>
          </div>
          {teammates.map((member, index) => {
            const memberName = member.fullName || t("registration.memberNumber", { number: index + 2 });
            return <section className="teammate-card" key={member.id} aria-labelledby={`${member.id}-title`}>
              <div className="teammate-heading">
                <h3 id={`${member.id}-title`}>{t("registration.memberNumber", { number: index + 2 })}</h3>
                {teamSize > round.teamSizeMin && <Button type="button" variant="ghost" size="sm" disabled={isSubmitting}
                  onClick={() => removeTeammate(index)}><Trash2Icon aria-hidden="true" />{t("registration.removeMember")}</Button>}
              </div>
              <div className="dashboard-fields">
                <Field label={t("fields.fullName")} error={errors[`teammates.${index}.fullName`]}>
                  <Input autoComplete="off" value={member.fullName} onChange={(event) => updateTeammate(member.id, "fullName", event.target.value)} aria-invalid={!!errors[`teammates.${index}.fullName`]} />
                </Field>
                <Field label={t("fields.email")} error={errors[`teammates.${index}.email`]}>
                  <Input autoComplete="off" type="email" pattern={form.gmailOnly ? ".+@gmail\\.com" : undefined} value={member.email} onChange={(event) => updateTeammate(member.id, "email", event.target.value)} aria-invalid={!!errors[`teammates.${index}.email`]} />
                </Field>
                <Field label={t("fields.birthdate")} error={errors[`teammates.${index}.birthdate`]}>
                  <Input autoComplete="off" type="date" min={birthdateRange.min} max={birthdateRange.max} value={member.birthdate} onChange={(event) => updateTeammate(member.id, "birthdate", event.target.value)} aria-invalid={!!errors[`teammates.${index}.birthdate`]} />
                </Field>
                <Field label={t("fields.university")} error={errors[`teammates.${index}.universityName`]}>
                  <Input autoComplete="off" value={member.universityName} onChange={(event) => updateTeammate(member.id, "universityName", event.target.value)} aria-invalid={!!errors[`teammates.${index}.universityName`]} />
                </Field>
                {collectsMemberPhone && <Field label={form.memberPhone === "optional" ? `${t("fields.phone")} (${t("registration.optional")})` : t("fields.phone")}
                  error={errors[`teammates.${index}.phone`]}>
                  <Input autoComplete="off" type="tel" value={member.phone} onChange={(event) => updateTeammate(member.id, "phone", event.target.value)} aria-invalid={!!errors[`teammates.${index}.phone`]} />
                </Field>}
                {collectsFacebook && <Field label={form.memberFacebook === "optional" ? `${t("fields.facebookProfileUrl")} (${t("registration.optional")})` : t("fields.facebookProfileUrl")}
                  error={errors[`teammates.${index}.facebookProfileUrl`]}>
                  <Input type="url" placeholder={t("fields.facebookProfilePlaceholder")} value={member.facebookProfileUrl}
                    onChange={(event) => updateTeammate(member.id, "facebookProfileUrl", event.target.value)} aria-invalid={!!errors[`teammates.${index}.facebookProfileUrl`]} />
                </Field>}
                {memberFields.map((field) => customInput(field, `${member.id}-answer-${field.key}`, member.answers[field.key] ?? "",
                  (value) => updateTeammateAnswer(member.id, field.key, value), errors[`teammates.${index}.answers.${field.key}`]))}
                {memberFiles(index + 1, memberName)}
              </div>
            </section>;
          })}
        </CardContent>
      </Card>}

      {collectsPreferences && <Card className="dashboard-card">
        <CardHeader>
          <p className="dashboard-card-index">{nextSection()} / {t("preferences.section")}</p>
          <CardTitle>{t("preferences.title")}</CardTitle>
          <p>{t("preferences.description", { count: round.preferenceCount, roundLabel: localize(round.name, locale) })}</p>
        </CardHeader>
        <CardContent>
          <PreferenceSelects tracks={round.tracks} values={preferenceIds}
            onChange={setPreferenceIds} error={errors.preferences} disabled={isSubmitting} />
        </CardContent>
      </Card>}

      {form.awarenessSource && <Card className="dashboard-card">
        <CardHeader>
          <p className="dashboard-card-index">{nextSection()} / {t("registration.awareness.section")}</p>
          <CardTitle>{t("registration.awareness.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <fieldset className="awareness-fieldset" aria-invalid={!!errors.awarenessSource}
            aria-describedby={errors.awarenessSource ? "awareness-source-error" : undefined}>
            <legend className="sr-only">{t("registration.awareness.title")}</legend>
            <div className="awareness-options">
              {awarenessSources.map((source) => (
                <label className="awareness-option" key={source}>
                  <input type="radio" name="awarenessSource" value={source}
                    checked={awarenessSource === source}
                    onChange={() => selectAwarenessSource(source)} />
                  <span>{t(`registration.awareness.options.${source}`)}</span>
                </label>
              ))}
            </div>
            {errors.awarenessSource &&
              <span className="field-error" id="awareness-source-error">{errors.awarenessSource}</span>}
          </fieldset>
          {awarenessDetailRequired && awarenessSource && (
            <div className="awareness-detail">
              <Field label={t(`registration.awareness.detailLabels.${awarenessSource as Exclude<AwarenessSource, "masc_fanpage" | "masc_community_group">}`)}
                error={errors.awarenessSourceDetail}>
                <Input value={awarenessSourceDetail} maxLength={200}
                  placeholder={t(`registration.awareness.detailPlaceholders.${awarenessSource as Exclude<AwarenessSource, "masc_fanpage" | "masc_community_group">}`)}
                  onChange={(event) => setAwarenessSourceDetail(event.target.value)}
                  aria-invalid={!!errors.awarenessSourceDetail} />
              </Field>
            </div>
          )}
        </CardContent>
      </Card>}

      {(errors.form || mutationError) && <p className="form-error" role="alert">{errors.form || mutationError}</p>}
      {uploadProgress !== null && <UploadProgress value={uploadProgress} />}
      <div className="registration-submit">
        <p>{t("registration.submitNote")}</p>
        <div className="registration-submit-action">
          {showValidationWarning && Object.keys(errors).length > 0 &&
            <p className="registration-validation-warning" role="alert">{t("registration.validationWarning")}</p>}
          <Button type="submit" size="lg" disabled={isSubmitting} aria-busy={isSubmitting}>
            {isSubmitting ? t("actions.submitting") : t("actions.submit")}
          </Button>
        </div>
      </div>
    </form>
  );
}
