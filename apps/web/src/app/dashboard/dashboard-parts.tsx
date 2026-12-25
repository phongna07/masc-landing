"use client";

import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import { Label } from "@masc-landing/ui/components/label";
import { Skeleton } from "@masc-landing/ui/components/skeleton";
import { cloneElement, useId } from "react";
import { RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";

export function StateCard({ title, description, retry }: { title: string; description: string; retry: () => void }) {
  const t = useTranslations("Dashboard");
  return <Card className="dashboard-state-card"><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent><p>{description}</p><Button onClick={retry}><RefreshCwIcon aria-hidden="true" />{t("actions.retry")}</Button></CardContent></Card>;
}

/** Shows one input with its label and error, and connects them for screen readers. */
export function Field({ label, error, full = false, children }: {
  label: string;
  error?: string;
  full?: boolean;
  children: React.ReactElement<{ id?: string; "aria-describedby"?: string }>;
}) {
  const generatedId = useId();
  const id = children.props.id ?? generatedId;
  const errorId = `${id}-error`;
  return <div className={`dashboard-field${full ? " field-full" : ""}`}>
    <Label htmlFor={id}>{label}</Label>
    {cloneElement(children, { id, "aria-describedby": error ? errorId : children.props["aria-describedby"] })}
    {error && <span className="field-error" id={errorId}>{error}</span>}
  </div>;
}

export function Detail({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

export function DashboardSkeleton() {
  return <div className="dashboard-skeleton"><Skeleton className="h-48 w-full" /><div><Skeleton className="h-40 w-full" /><Skeleton className="h-40 w-full" /></div><Skeleton className="h-64 w-full" /></div>;
}
