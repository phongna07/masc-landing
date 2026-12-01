"use client";

import type { AppRouter } from "@masc-landing/api/routers/index";
import { env } from "@masc-landing/env/web";
import { localize, type CustomField } from "@masc-landing/api/rounds";
import { shouldShowProblemStatementReminder } from "@masc-landing/api/round-problem-statements";
import {
  countRoundOneCvProofMembers,
  ROUND_ONE_CV_PROOF_ACCEPT,
  roundOneCvProofFileInfo,
} from "@masc-landing/api/round-one-cv-proof-files";
import { getEligibleBirthdateRange, isEligibleBirthdate } from "@masc-landing/api/registration";
import {
  awarenessSources,
  awarenessSourcesRequiringDetail,
  type AwarenessSource,
  containsEmoji,
  normalizeFacebookProfileUrl,
} from "@masc-landing/api/registration-schema";
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "@masc-landing/ui/components/accordion";
import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@masc-landing/ui/components/dialog";
import { Input } from "@masc-landing/ui/components/input";
import { Label } from "@masc-landing/ui/components/label";
import { Skeleton } from "@masc-landing/ui/components/skeleton";
import { Textarea } from "@masc-landing/ui/components/textarea";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import {
  ArrowDownIcon, ArrowRightIcon, CheckCircle2Icon, ChevronDownIcon, CircleXIcon, FilePlus2Icon,
  FileTextIcon, ListChecksIcon, MegaphoneIcon, MessageSquareQuoteIcon, PlusIcon, RefreshCwIcon, Trash2Icon,
  TicketIcon, TriangleAlertIcon, XIcon
} from "lucide-react";
import type { Route } from "next";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import type { FormEvent } from "react";
import { toast } from "sonner";

import FileInput from "@/components/file-input";
import LanguageSwitcher from "@/components/language-switcher";
import UserMenu from "@/components/user-menu";
import { BrandLogo } from "@/components/hero-brand-logo";
import { useRoundLabel } from "@/hooks/use-round-label";
import { authClient } from "@/lib/auth-client";
import { queryClient, trpc } from "@/utils/trpc";
import AnnouncementsSkeleton from "./announcements-skeleton";
import PromotionAnnouncements from "./promotion-announcements";
import RoundSubmission from "./round-submission";
import { ProblemStatementPreview } from "./problem-statement-preview";

type Session = typeof authClient.$Infer.Session;
type Outputs = inferRouterOutputs<AppRouter>;
type PublicRound = Outputs["registration"]["rounds"][number];
type Membership = Outputs["registration"]["current"];
type RegisteredMembership = Extract<Membership, { registered: true }>;
type Memberships = Outputs["registration"]["memberships"];
type SubmissionStatuses = Outputs["roundSubmission"]["statuses"];
type UploadLimits = Outputs["uploadLimits"];
type UserAnnouncements = Outputs["userAnnouncements"]["listMine"];
type RegistrationPath = NonNullable<PublicRound["registrationPath"]>;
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

const AnnouncementsFeed = dynamic(() => import("./announcements-feed"), {
  loading: () => <AnnouncementsSkeleton />,
});

export default function Dashboard({ session, activeRound, initialRounds, initialMemberships, initialSubmissionStatuses,
  initialUploadLimits, initialUserAnnouncements }: {
    session: Session;
    activeRound: string | null;
    initialRounds: PublicRound[];
    initialMemberships: Memberships;
    initialSubmissionStatuses: SubmissionStatuses;
    initialUploadLimits: UploadLimits;
    initialUserAnnouncements: UserAnnouncements;
  }) {
  const t = useTranslations("Dashboard");
  const roundLabel = useRoundLabel();
  const rounds = useQuery({ ...trpc.registration.rounds.queryOptions(), initialData: initialRounds });
  const memberships = useQuery({ ...trpc.registration.memberships.queryOptions(), initialData: initialMemberships });
  const submissionStatuses = useQuery({
    ...trpc.roundSubmission.statuses.queryOptions(),
    initialData: initialSubmissionStatuses,
  });
  const uploadLimits = useQuery({ ...trpc.uploadLimits.queryOptions(), initialData: initialUploadLimits });
  const round = activeRound ? rounds.data?.find((candidate) => candidate.id === activeRound) ?? null : null;

  return (
    <div className="dashboard-page">
      <header className="dashboard-navbar">
        <Link className="brand" href="/" aria-label={t("nav.homeLabel")}>
          <BrandLogo className="brand-logo" />
          <span className="brand-copy">
            Marketing All-Star Challenge 2026
            <br />
            <small>HYPERNOVA</small>
          </span>
        </Link>
        <div className="dashboard-nav-actions">
          {env.NEXT_PUBLIC_IS_SELLING_TICKETS_OPENED && <Link className="dashboard-ticket-nav" href="/my-tickets">
            <TicketIcon aria-hidden="true" />{t("actions.myTickets")}
          </Link>}
          <LanguageSwitcher />
          <UserMenu />
        </div>
      </header>

      <main className="dashboard-main">
        <div className="dashboard-heading-row">
          <div className="dashboard-heading">
            <p className="dashboard-eyebrow">{t("eyebrow")}</p>
            <h1>{activeRound ? t("hub.roundTitle", { roundLabel: roundLabel(activeRound) }) : t("title")}</h1>
            <p>{t("welcome", { name: session.user.name })}</p>
          </div>
          {!activeRound && <Button className="dashboard-announcement-jump" variant="outline"
            nativeButton={false} render={<a href="#dashboard-announcements" />}>
            <MegaphoneIcon aria-hidden="true" />
            {t("actions.announcement")}
            <ArrowDownIcon aria-hidden="true" />
          </Button>}
        </div>

        {env.NEXT_PUBLIC_IS_SELLING_TICKETS_OPENED && !activeRound && <section className="dashboard-ticket-promo" aria-labelledby="dashboard-ticket-promo-title">
          <div className="dashboard-ticket-promo-copy">
            <p className="dashboard-eyebrow"><TicketIcon aria-hidden="true" />{t("ticketSale.eyebrow")}</p>
            <h2 id="dashboard-ticket-promo-title">{t("ticketSale.title")}</h2>
            <p>{t("ticketSale.description")}</p>
          </div>
          <div className="dashboard-ticket-promo-actions">
            <Button className="dashboard-ticket-buy" size="lg" nativeButton={false} render={<Link href="/tickets" />}>
              {t("ticketSale.buy")}<ArrowRightIcon aria-hidden="true" />
            </Button>
            <Link className="dashboard-ticket-secondary" href="/my-tickets">{t("actions.myTickets")}</Link>
          </div>
        </section>}

        {!activeRound && <PromotionAnnouncements initialAnnouncements={initialUserAnnouncements} />}

        {rounds.isPending || memberships.isPending || uploadLimits.isPending ? (
          <DashboardSkeleton />
        ) : rounds.isError || memberships.isError || uploadLimits.isError ? (
          <Card className="dashboard-state-card">
            <CardHeader>
              <CardTitle>{t("errors.loadTitle")}</CardTitle>
            </CardHeader>
            <CardContent>
              <p>{t("errors.loadDescription")}</p>
              <Button onClick={() => { rounds.refetch(); memberships.refetch(); uploadLimits.refetch(); }}>
                <RefreshCwIcon aria-hidden="true" /> {t("actions.retry")}
              </Button>
            </CardContent>
          </Card>
        ) : !activeRound ? <RoundHub rounds={rounds.data} memberships={memberships.data}
          submissionStatuses={submissionStatuses.data ?? initialSubmissionStatuses} />
          : round ? <RoundDashboard round={round} session={session} uploadLimits={uploadLimits.data} />
            : <StateCard title={t("hub.notEligible")} description={t("errors.loadDescription")} retry={() => rounds.refetch()} />}
      </main>
    </div>
  );
}

function RoundHub({ rounds, memberships, submissionStatuses }: {
  rounds: PublicRound[];
  memberships: Memberships;
  submissionStatuses: SubmissionStatuses;
}) {
  const t = useTranslations("Dashboard");
  const locale = useLocale();
  const roundLabel = useRoundLabel();
  const visibleRounds = rounds.filter((round) => round.dashboardVisible);

  return <div className="round-hub">
    {visibleRounds.length === 0 ? <Card className="dashboard-state-card"><CardHeader><CardTitle>{t("hub.emptyTitle")}</CardTitle></CardHeader>
      <CardContent><p>{t("hub.emptyDescription")}</p></CardContent></Card>
      : <div className="round-entry-grid">{visibleRounds.map((round) => {
        const membership = memberships[round.id];
        const submissionStatus = submissionStatuses[round.id] ?? null;
        const hasRegistration = round.registrationPath !== null;
        const canApply = !membership && hasRegistration && round.admissionOpen;
        const joinedSourceRound = round.promotionSourceRoundIds.find((sourceId) => memberships[sourceId]);
        const description = canApply && round.registrationPath?.kind === "application" && joinedSourceRound
          ? t("hub.applicationAlternative", { roundLabel: roundLabel(joinedSourceRound) })
          : round.description ? localize(round.description, locale) : null;
        const state = round.isEnded ? "ended" : membership ? membership.team.status : canApply ? "open"
          : hasRegistration ? "closed" : "locked";
        const isSubmissionOngoing = membership?.team.status === "approved" && round.submissionOpen
          && round.deliverables.some((deliverable) => deliverable.isOpen && (!deliverable.requiresTrack
            || membership.team.assignedTrack?.isSubmissionOpen === true));
        const needsPreferences = round.trackMode === "ranked_preferences" && membership
          && membership.team.preferenceStatus === "not_submitted" && membership.team.status === "approved";
        const stateLabel = round.isEnded ? t("hub.ended") : isSubmissionOngoing ? t("hub.ongoing")
          : membership ? t(`status.${membership.team.status}`) : canApply ? t("hub.open")
            : hasRegistration ? t("hub.closed") : t("hub.notEligible");
        const href = `/dashboard/${round.slug}` as Route;
        return <Card className={`dashboard-card round-entry-card round-entry-card-${state}`} key={round.id}>
          {membership?.team.isEliminated && <div
            className="round-entry-submission-status round-entry-submission-status-eliminated">
            <CircleXIcon aria-hidden="true" />
            <p>{round.eliminationMessage ? localize(round.eliminationMessage, locale) : t("hub.eliminationDefault")}</p>
          </div>}
          {needsPreferences && <div className="round-entry-submission-status round-entry-submission-status-feedback">
            <ListChecksIcon aria-hidden="true" />
            <p>{t("hub.preferenceReminder", { roundLabel: roundLabel(round.id) })}</p>
          </div>}
          {shouldShowProblemStatementReminder({
            round: round.id,
            membership: membership ?? { registered: false, round: round.id },
            isPublished: round.problemStatementPublished,
            isSubmissionOpen: round.submissionOpen,
            deliverables: round.deliverables,
          }) && <div className="round-entry-submission-status round-entry-submission-status-feedback">
            <FileTextIcon aria-hidden="true" />
            <p>{t("hub.problemStatementPublished", { roundLabel: roundLabel(round.id) })}</p>
          </div>}
          {membership && submissionStatus && <div
            className={`round-entry-submission-status round-entry-submission-status-${submissionStatus}`}>
            {submissionStatus === "feedback" ? <MessageSquareQuoteIcon aria-hidden="true" />
              : <CheckCircle2Icon aria-hidden="true" />}
            <p>{t(`hub.submissionStatus.${submissionStatus}`)}</p>
          </div>}
          <CardHeader>
            <div className="round-entry-topline"><p className="dashboard-card-index">{round.tagline ? localize(round.tagline, locale) : ""}</p>
              <span className={`status-badge status-${state}`}>{stateLabel}</span></div>
            <CardTitle className="uppercase">{t("tabs.round", { roundLabel: roundLabel(round.id) })}</CardTitle>
            {!membership && description && <p>{description}</p>}
          </CardHeader>
          <CardContent>
            {membership ? <div className="round-entry-registration">
              <div className="round-entry-team">
                <span>{t("hub.registeredTeam")}</span><strong>{membership.team.name}</strong>
              </div>
              <Button nativeButton={false} render={<Link href={href} />}>
                {t("hub.go", { roundLabel: roundLabel(round.id) })}<ArrowRightIcon aria-hidden="true" /></Button>
            </div> : <>
              {!canApply && <p className="round-entry-unavailable">
                {hasRegistration ? t("hub.closedDescription") : t("hub.eligibilityDescription", { roundLabel: roundLabel(round.id) })}</p>}
              {canApply && <Button nativeButton={false} render={<Link href={href} />}>
                {t("hub.apply", { roundLabel: roundLabel(round.id) })}<ArrowRightIcon aria-hidden="true" /></Button>}
            </>}
          </CardContent>
        </Card>;
      })}</div>}
    <section id="dashboard-announcements" className="announcement-section" aria-labelledby="dashboard-announcements-title">
      <div className="announcement-section-heading">
        <div><p className="dashboard-card-index">{t("tabs.announcements")}</p>
          <h2 id="dashboard-announcements-title">{t("hub.announcementsTitle")}</h2>
          <p>{t("hub.announcementsDescription")}</p></div>
      </div>
      <AnnouncementsFeed />
    </section>
  </div>;
}

function RoundDashboard({ round, session, uploadLimits }: {
  round: PublicRound;
  session: Session;
  uploadLimits: UploadLimits;
}) {
  const t = useTranslations("Dashboard");
  const roundLabel = useRoundLabel();
  const membership = useQuery(trpc.registration.current.queryOptions({ round: round.id }));
  if (membership.isPending) return <DashboardSkeleton />;
  if (membership.isError) return <StateCard title={t("errors.loadTitle")} description={t("errors.loadDescription")} retry={() => membership.refetch()} />;
  const back = <Link className="admin-back-link" href="/dashboard">← {t("hub.back")}</Link>;
  if (!membership.data.registered) {
    return <div className="team-dashboard">{back}
      {round.registrationPath
        ? round.admissionOpen ? <RegistrationForm session={session} round={round} path={round.registrationPath}
          maxCvFileSize={uploadLimits.participantCv} />
          : <Card className="dashboard-state-card"><CardHeader><CardTitle>{t("hub.closed")}</CardTitle></CardHeader><CardContent><p>{t("hub.closedDescription")}</p></CardContent></Card>
        : <Card className="dashboard-state-card"><CardHeader><CardTitle>{t("hub.notEligible")}</CardTitle></CardHeader><CardContent><p>{t("hub.eligibilityDescription", { roundLabel: roundLabel(round.id) })}</p></CardContent></Card>}
    </div>;
  }
  const team = membership.data.team;
  const isApproved = team.status === "approved";
  const hasTrackCard = round.trackMode !== "none";
  const submittableDeliverables = round.deliverables.filter((deliverable) => !deliverable.requiresTrack || team.assignedTrack);
  let section = 1;
  return <div className="team-dashboard">{back}
    <TeamOverview membership={membership.data} round={round} />
    {hasTrackCard && <RoundTrackCard membership={membership.data} round={round} sectionNumber={String(section += 1).padStart(2, "0")} />}
    {isApproved && <RoundDocument round={round} />}
    {isApproved && submittableDeliverables.map((deliverable) => <RoundSubmission key={deliverable.id} round={round.id}
      deliverable={deliverable} showDeliverableName={round.deliverables.length > 1}
      sectionNumber={String(section += 1).padStart(2, "0")} />)}
  </div>;
}

function StateCard({ title, description, retry }: { title: string; description: string; retry: () => void }) {
  const t = useTranslations("Dashboard");
  return <Card className="dashboard-state-card"><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent><p>{description}</p><Button onClick={retry}><RefreshCwIcon aria-hidden="true" />{t("actions.retry")}</Button></CardContent></Card>;
}

function RegistrationForm({ session, round, path, maxCvFileSize }: {
  session: Session;
  round: PublicRound;
  path: RegistrationPath;
  maxCvFileSize: number;
}) {
  const t = useTranslations("Dashboard");
  const locale = useLocale();
  const { form } = path;
  const collectsMemberPhone = form.memberPhone !== "off";
  const collectsFacebook = form.memberFacebook !== "off";
  const collectsPreferences = form.preferences && round.trackMode === "ranked_preferences";
  const teamFields = form.customFields.filter((field) => field.scope === "team");
  const memberFields = form.customFields.filter((field) => field.scope === "member");
  const [teamName, setTeamName] = useState("");
  const [captainFullName, setCaptainFullName] = useState(session.user.name);
  const captainEmail = session.user.email;
  const [captainBirthdate, setCaptainBirthdate] = useState("");
  const [captainPhone, setCaptainPhone] = useState("");
  const [captainFacebookProfileUrl, setCaptainFacebookProfileUrl] = useState("");
  const [captainUniversityName, setCaptainUniversityName] = useState("");
  const [captainAnswers, setCaptainAnswers] = useState<Record<string, string>>({});
  const [teamAnswers, setTeamAnswers] = useState<Record<string, string>>({});
  const [awarenessSource, setAwarenessSource] = useState<AwarenessSource | "">("");
  const [awarenessSourceDetail, setAwarenessSourceDetail] = useState("");
  const [teammates, setTeammates] = useState<Teammate[]>(
    () => Array.from({ length: round.teamSizeMin - 1 }, () => emptyTeammate()),
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [showValidationWarning, setShowValidationWarning] = useState(false);
  const [cvFiles, setCvFiles] = useState<(File | null)[]>(() => Array.from({ length: round.teamSizeMin }, () => null));
  const [proofFiles, setProofFiles] = useState<File[][]>(() => Array.from({ length: round.teamSizeMin }, () => []));
  const [uploading, setUploading] = useState(false);
  const [preferenceIds, setPreferenceIds] = useState(() => Array.from({ length: round.preferenceCount }, () => ""));
  const proofCoverageErrorId = useId();
  const birthdateRange = getEligibleBirthdateRange();
  const proofMemberCount = countRoundOneCvProofMembers(proofFiles);
  const teamSize = teammates.length + 1;
  const minProofMembers = Math.min(form.proofs.minMembers, teamSize);

  const register = useMutation(trpc.registration.register.mutationOptions({
    onSuccess: async () => {
      toast.success(t("success.created"));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: trpc.registration.current.queryKey({ round: round.id }) }),
        queryClient.invalidateQueries({ queryKey: trpc.registration.memberships.queryKey() }),
      ]);
    },
  }));
  const createUploadUrl = useMutation(trpc.registration.createUploadUrl.mutationOptions());
  const isSubmitting = register.isPending || uploading;
  const awarenessDetailRequired = form.awarenessSource && awarenessSource !== "" &&
    awarenessSourcesRequiringDetail.includes(awarenessSource);

  const cvFileError = (file: File | null) => {
    if (!file) return t("validation.required");
    if (!file.name.toLowerCase().endsWith(".pdf")) return t("registration.cv.fileType");
    if (file.size === 0) return t("registration.cv.fileEmpty", { filename: file.name });
    if (file.size > maxCvFileSize) {
      return t("registration.cv.fileSizeNamed", { filename: file.name, maxSize: formatUploadLimit(maxCvFileSize) });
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
              next[`proofs.${memberIndex}`] = t("registration.cvProofs.fileSizeNamed", { filename: file.name, maxSize: formatUploadLimit(maxCvFileSize) });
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

  const uploadFile = async (memberIndex: number, kind: RegistrationUploadKind, file: File) => {
    const mimeType = kind === "cv" ? "application/pdf" : roundOneCvProofFileInfo(file.name, file.type)?.mimeType;
    if (!mimeType) throw new Error("UNSUPPORTED_FILE");
    const metadata = { filename: file.name, mimeType, fileSize: file.size };
    const signed = await withRegistrationFileContext(createUploadUrl.mutateAsync({ round: round.id, kind, ...metadata }),
      { kind, memberIndex, filename: file.name });
    const response = await fetch(signed.uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": mimeType } });
    if (!response.ok) throw new Error("UPLOAD_FAILED");
    return { memberIndex, kind, uploadId: signed.uploadId, ...metadata };
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    register.reset();
    if (!validate()) return;
    setUploading(true);
    let uploadStage: RegistrationUploadKind | "finalize" = "cv";
    try {
      const cvUploads = form.cv
        ? await Promise.all(cvFiles.map((file, index) => uploadFile(index, "cv", file!)))
        : [];
      uploadStage = "proof";
      const selectedProofs = form.proofs.enabled
        ? proofFiles.flatMap((files, memberIndex) => files.map((file) => ({ memberIndex, file })))
        : [];
      const proofUploads = await mapWithConcurrency(selectedProofs, 4, ({ memberIndex, file }) => uploadFile(memberIndex, "proof", file));
      uploadStage = "finalize";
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
              filename, maxSize: formatUploadLimit(currentLimit),
            });
        };
        if (cause instanceof RegistrationFileUploadError) setFileError(cause.kind, cause.memberIndex, cause.filename);
        setErrors((current) => {
          const next = { ...current, ...fileErrors };
          delete next.form;
          if (!Object.keys(fileErrors).length) {
            next.form = t(fileFailure === "FILE_TOO_LARGE" ? "registration.cv.fileSize" : "registration.cv.uploadError", {
              maxSize: formatUploadLimit(currentLimit),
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
    } finally { setUploading(false); }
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
  const memberFiles = (index: number, name: string) => (form.cv || form.proofs.enabled) && <Field full error={errors[`cvs.${index}`]}>
    <div className="cv-proof-controls">
      {form.cv && <div>
        <Label>{t("registration.cv.memberLabel", { name })}</Label>
        <FileInput selectedFileName={selectedFileLabel(cvFiles[index])} accept=".pdf,application/pdf"
          aria-invalid={!!errors[`cvs.${index}`]} onChange={(event) => updateCvFile(index, event.target.files?.[0] ?? null)} />
        <span className="field-hint">{t("registration.cv.description", { maxSize: formatUploadLimit(maxCvFileSize) })}</span>
      </div>}
      {form.proofs.enabled && <ProofFilesDialog memberName={name} files={proofFiles[index] ?? []}
        error={errors[`proofs.${index}`]} maxFileSize={maxCvFileSize} maxPerMember={form.proofs.maxPerMember}
        minMembers={minProofMembers} disabled={isSubmitting}
        proofMemberCount={proofMemberCount} proofMemberTotal={proofFiles.length}
        coverageError={errors.proofCoverage} coverageErrorId={proofCoverageErrorId}
        showCoverageError={index === 0} onChange={(files) => updateProofFiles(index, files)} />}
    </div>
  </Field>;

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
      </Card>

      <Card className="dashboard-card">
        <CardHeader>
          <p className="dashboard-card-index">{nextSection()} / {t("registration.teamSection")}</p>
          <CardTitle>{t("registration.teamDetails")}</CardTitle>
        </CardHeader>
        <CardContent className="dashboard-fields">
          <Field label={t("fields.teamName")} error={errors.teamName}>
            <Input value={teamName} onChange={(event) => setTeamName(event.target.value)} aria-invalid={!!errors.teamName} />
          </Field>
          {!collectsMemberPhone && <Field label={t("fields.captainPhone")} error={errors.captainPhone}>
            <Input type="tel" value={captainPhone} onChange={(event) => setCaptainPhone(event.target.value)} aria-invalid={!!errors.captainPhone} />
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
            <Input value={captainFullName} onChange={(event) => setCaptainFullName(event.target.value)} aria-invalid={!!errors.captainFullName} />
          </Field>
          <Field label={t("fields.email")} error={errors.captainEmail}>
            <Input type="email" value={captainEmail} readOnly aria-readonly="true" aria-invalid={!!errors.captainEmail} />
          </Field>
          <Field label={t("fields.birthdate")} error={errors.captainBirthdate}>
            <Input type="date" min={birthdateRange.min} max={birthdateRange.max} value={captainBirthdate} onChange={(event) => setCaptainBirthdate(event.target.value)} aria-invalid={!!errors.captainBirthdate} />
          </Field>
          <Field label={t("fields.university")} error={errors.captainUniversityName}>
            <Input value={captainUniversityName} onChange={(event) => setCaptainUniversityName(event.target.value)} aria-invalid={!!errors.captainUniversityName} />
          </Field>
          {collectsMemberPhone && <Field label={t("fields.phone")} error={errors.captainPhone}>
            <Input type="tel" value={captainPhone} onChange={(event) => setCaptainPhone(event.target.value)} aria-invalid={!!errors.captainPhone} />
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
                  <Input value={member.fullName} onChange={(event) => updateTeammate(member.id, "fullName", event.target.value)} aria-invalid={!!errors[`teammates.${index}.fullName`]} />
                </Field>
                <Field label={t("fields.email")} error={errors[`teammates.${index}.email`]}>
                  <Input type="email" pattern={form.gmailOnly ? ".+@gmail\\.com" : undefined} value={member.email} onChange={(event) => updateTeammate(member.id, "email", event.target.value)} aria-invalid={!!errors[`teammates.${index}.email`]} />
                </Field>
                <Field label={t("fields.birthdate")} error={errors[`teammates.${index}.birthdate`]}>
                  <Input type="date" min={birthdateRange.min} max={birthdateRange.max} value={member.birthdate} onChange={(event) => updateTeammate(member.id, "birthdate", event.target.value)} aria-invalid={!!errors[`teammates.${index}.birthdate`]} />
                </Field>
                <Field label={t("fields.university")} error={errors[`teammates.${index}.universityName`]}>
                  <Input value={member.universityName} onChange={(event) => updateTeammate(member.id, "universityName", event.target.value)} aria-invalid={!!errors[`teammates.${index}.universityName`]} />
                </Field>
                {collectsMemberPhone && <Field label={form.memberPhone === "optional" ? `${t("fields.phone")} (${t("registration.optional")})` : t("fields.phone")}
                  error={errors[`teammates.${index}.phone`]}>
                  <Input type="tel" value={member.phone} onChange={(event) => updateTeammate(member.id, "phone", event.target.value)} aria-invalid={!!errors[`teammates.${index}.phone`]} />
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

function PreferenceSelects({ tracks, values, onChange, error, disabled = false }: {
  tracks: { id: string; name: string }[];
  values: string[];
  onChange: (values: string[]) => void;
  error?: string;
  disabled?: boolean;
}) {
  const t = useTranslations("Dashboard");
  return <div className="preference-select-group">
    {values.map((value, index) => <Field key={index} label={t("preferences.rank", { rank: index + 1 })}>
      <select className="preference-select" value={value} disabled={disabled}
        aria-invalid={!!error} onChange={(event) => onChange(values.map((item, itemIndex) =>
          itemIndex === index ? event.target.value : item))}>
        <option value="">{t("preferences.selectPlaceholder")}</option>
        {tracks.map((track) => <option key={track.id} value={track.id}
          disabled={value !== track.id && values.includes(track.id)}>{track.name}</option>)}
      </select>
    </Field>)}
    {error && <p className="field-error preference-error" role="alert">{error}</p>}
  </div>;
}

function RoundTrackCard({ membership, round, sectionNumber }: {
  membership: RegisteredMembership;
  round: PublicRound;
  sectionNumber: string;
}) {
  const t = useTranslations("Dashboard");
  const locale = useLocale();
  const team = membership.team;
  const isAssigned = team.preferenceStatus === "assigned";
  const isRanked = round.trackMode === "ranked_preferences";
  const [values, setValues] = useState(() => Array.from({ length: round.preferenceCount }, () => ""));
  const [error, setError] = useState<string | undefined>();
  const submitPreferences = useMutation(trpc.registration.submitPreferences.mutationOptions({
    onSuccess: async () => {
      toast.success(t("preferences.submitSuccess"));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: trpc.registration.current.queryKey({ round: round.id }) }),
        queryClient.invalidateQueries({ queryKey: trpc.registration.memberships.queryKey() }),
      ]);
    },
    onError: (cause) => setError(cause.data?.code === "CONFLICT"
      ? t("preferences.alreadySubmitted") : t("preferences.submitError")),
  }));
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (values.some((id) => !id) || new Set(values).size !== values.length) {
      setError(t("preferences.validation", { count: round.preferenceCount }));
      return;
    }
    setError(undefined);
    submitPreferences.mutate({ round: round.id, preferenceIds: values });
  };
  if (!isRanked && !isAssigned) return null;
  const notEnoughTracks = round.tracks.length < round.preferenceCount;
  return <Card className="dashboard-card preference-card">
    <CardHeader>
      <div className="preference-heading-row">
        <div><p className="dashboard-card-index">{sectionNumber} / {t(isAssigned
          ? "preferences.assignedSection" : "preferences.section")}</p>
          <CardTitle>{t(isAssigned ? "preferences.assignedTitle" : "preferences.title")}</CardTitle></div>
        {isRanked && <span className={`preference-status preference-status-${team.preferenceStatus}`}>
          {t(`preferences.status.${team.preferenceStatus}`)}
        </span>}
      </div>
      <p>{isAssigned ? t("preferences.assignedDescription")
        : t("preferences.description", { count: round.preferenceCount, roundLabel: localize(round.name, locale) })}</p>
    </CardHeader>
    <CardContent>
      {isRanked && team.preferenceStatus === "not_submitted" ? membership.role === "captain" ?
        <form className="preference-form" onSubmit={submit} noValidate>
          {notEnoughTracks ? <p className="form-error" role="alert">{t("preferences.unavailable", { count: round.preferenceCount })}</p> :
            <PreferenceSelects tracks={round.tracks} values={values} onChange={setValues}
              error={error} disabled={submitPreferences.isPending} />}
          <Button type="submit" disabled={submitPreferences.isPending || notEnoughTracks}>
            {submitPreferences.isPending ? t("preferences.submitting") : t("preferences.submit")}
          </Button>
        </form> : <p className="preference-message">{t("preferences.captainRequired")}</p>
        : <div className="preference-summary">
          {team.preferences.length > 0 && <ol>{team.preferences.map((preference, index) => <li key={preference.id}>
            {t("preferences.summaryRank", { rank: index + 1 })}{": "}{preference.name}
          </li>)}</ol>}
          {team.assignedTrack
            ? <><div className="assigned-track"><span>{t("preferences.assignedTrack")}</span>
              <strong>{team.assignedTrack.name}</strong></div>
              {team.status === "approved" && <AssignedTrackDocument round={round.id} />}</>
            : <p className="preference-message">{t("preferences.waitingAssignment")}</p>}
        </div>}
    </CardContent>
  </Card>;
}

function AssignedTrackDocument({ round }: { round: string }) {
  const t = useTranslations("Dashboard");
  const documents = useQuery(trpc.roundProblemStatement.current.queryOptions({ round }));

  if (documents.isPending) return <p className="problem-statement-message">{t("preferences.problemStatement.loading")}</p>;
  if (documents.isError) {
    return <div className="problem-statement-message problem-statement-error">
      <p>{t("errors.loadDescription")}</p>
      <Button type="button" size="sm" variant="outline" onClick={() => documents.refetch()}>
        <RefreshCwIcon aria-hidden="true" />{t("preferences.problemStatement.retry")}
      </Button>
    </div>;
  }
  if (!documents.data.trackDocument) {
    return <p className="problem-statement-message">{t("preferences.problemStatement.unavailable")}</p>;
  }
  return <ProblemStatementPreview statement={documents.data.trackDocument} />;
}

function RoundDocument({ round }: { round: PublicRound }) {
  const t = useTranslations("Dashboard");
  const roundLabel = useRoundLabel()(round.id);
  const documents = useQuery({ ...trpc.roundProblemStatement.current.queryOptions({ round: round.id }), enabled: round.problemStatementPublished });
  if (!round.problemStatementPublished || !documents.data?.roundDocument) return null;
  return <Card className="dashboard-card">
    <CardHeader><CardTitle>{t("problemStatement.title", { roundLabel })}</CardTitle></CardHeader>
    <CardContent><ProblemStatementPreview statement={documents.data.roundDocument} /></CardContent>
  </Card>;
}

function TeamOverview({ membership, round }: { membership: RegisteredMembership; round: PublicRound }) {
  const t = useTranslations("Dashboard");
  const format = useFormatter();
  const locale = useLocale();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const cvDownload = useMutation(trpc.registration.createMemberCvDownloadUrl.mutationOptions({
    onSuccess: ({ downloadUrl }) => window.location.assign(downloadUrl),
    onError: () => toast.error(t("registration.cv.downloadError")),
  }));
  const team = membership.team;
  const captain = team.members.find((member) => member.isCaptain);
  const showContacts = team.members.some((member) => member.phone || member.facebookProfileUrl);
  const showCv = team.members.some((member) => member.hasCv);
  const fields = round.registrationPath?.form.customFields ?? [];
  const teamAnswers = Object.entries(team.answers);
  return (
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
                      <th scope="col" aria-label="Number">#</th>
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
          </div>
        </AccordionPanel>
      </AccordionItem>
    </Accordion>
  );
}

function ProofFilesDialog({ memberName, files, maxFileSize, maxPerMember, minMembers, disabled, error, proofMemberCount, proofMemberTotal,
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
          maxSize: formatUploadLimit(maxFileSize),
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
    <Label>{t("registration.cvProofs.mainLabel")}</Label>
    <Button type="button" variant="outline" disabled={disabled} onClick={() => setOpen(true)}
      aria-invalid={!!coverageError}
      aria-describedby={`${coverageProgressId}${coverageError ? ` ${coverageErrorId}` : ""}`}>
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
    {error && <span className="field-error">{error}</span>}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="cv-proof-dialog">
        <DialogHeader>
          <DialogTitle>{t("registration.cvProofs.dialogTitle", { name: memberName })}</DialogTitle>
          <DialogDescription>{t("registration.cvProofs.dialogDescription", {
            count: maxPerMember,
            maxSize: formatUploadLimit(maxFileSize),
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
            <span><strong>{file.name}</strong><small>{formatBytes(file.size)}</small></span>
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

function proofFileIdentity(file: File) {
  return `${file.name}\u0000${file.size}\u0000${file.lastModified}`;
}

type UploadFileFailure = "FILE_EMPTY" | "FILE_TOO_LARGE";
type RegistrationUploadKind = "cv" | "proof";
type RegistrationFileContext = {
  kind: RegistrationUploadKind;
  memberIndex: number;
  filename: string;
};

class RegistrationFileUploadError extends Error {
  constructor(
    readonly reason: UploadFileFailure,
    readonly kind: RegistrationUploadKind,
    readonly memberIndex: number,
    readonly filename: string,
  ) {
    super(reason);
    this.name = "RegistrationFileUploadError";
  }
}

function uploadFileFailure(cause: unknown): UploadFileFailure | null {
  if (!(cause instanceof Error)) return null;
  return cause.message === "FILE_EMPTY" || cause.message === "FILE_TOO_LARGE"
    ? cause.message
    : null;
}

async function withRegistrationFileContext<Result>(promise: Promise<Result>, context: RegistrationFileContext) {
  try {
    return await promise;
  } catch (cause) {
    const reason = uploadFileFailure(cause);
    if (reason) {
      throw new RegistrationFileUploadError(reason, context.kind, context.memberIndex, context.filename);
    }
    throw cause;
  }
}

async function mapWithConcurrency<Item, Result>(items: Item[], concurrency: number,
  mapper: (item: Item) => Promise<Result>) {
  const results = new Array<Result>(items.length);
  let nextIndex = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      results[index] = await mapper(items[index]!);
    }
  }));
  return results;
}

function Field({ label, error, full = false, children }: { label?: string; error?: string; full?: boolean; children: React.ReactNode }) {
  return <div className={`dashboard-field${full ? " field-full" : ""}`}>{label && <Label>{label}</Label>}{children}{error && <span className="field-error">{error}</span>}</div>;
}

function Detail({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

function formatUploadLimit(bytes: number) {
  return `${bytes / 1024 / 1024} MiB`;
}

function selectedFileLabel(file: File | null | undefined) {
  return file ? `${file.name} · ${formatBytes(file.size)}` : null;
}

function formatBytes(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.ceil(bytes / 1024)} KiB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
}

function DashboardSkeleton() {
  return <div className="dashboard-skeleton"><Skeleton className="h-48 w-full" /><div><Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" /></div><Skeleton className="h-64 w-full" /></div>;
}
