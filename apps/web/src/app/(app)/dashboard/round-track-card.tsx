"use client";

import { localize } from "@masc-landing/api/rounds";
import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCwIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { toast } from "sonner";

import { trpc } from "@/utils/trpc";
import { Field } from "./dashboard-parts";
import { ProblemStatementPreview } from "./problem-statement-preview";
import type { PublicRound, RegisteredMembership } from "./types";

export function PreferenceSelects({ tracks, values, onChange, error, disabled = false }: {
  tracks: { id: string; name: string }[];
  values: string[];
  onChange: (values: string[]) => void;
  error?: string;
  disabled?: boolean;
}) {
  const t = useTranslations("Dashboard");
  const errorId = useId();
  return <div className="preference-select-group">
    {values.map((value, index) => <Field key={index} label={t("preferences.rank", { rank: index + 1 })}>
      <select className="preference-select" value={value} disabled={disabled}
        aria-invalid={!!error} aria-describedby={error ? errorId : undefined} onChange={(event) => onChange(values.map((item, itemIndex) =>
          itemIndex === index ? event.target.value : item))}>
        <option value="">{t("preferences.selectPlaceholder")}</option>
        {tracks.map((track) => <option key={track.id} value={track.id}
          disabled={value !== track.id && values.includes(track.id)}>{track.name}</option>)}
      </select>
    </Field>)}
    {error && <p className="field-error preference-error" id={errorId} role="alert">{error}</p>}
  </div>;
}

export function RoundTrackCard({ membership, round, sectionNumber }: {
  membership: RegisteredMembership;
  round: PublicRound;
  sectionNumber: string;
}) {
  const queryClient = useQueryClient();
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
  if (documents.isLoadingError) {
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
