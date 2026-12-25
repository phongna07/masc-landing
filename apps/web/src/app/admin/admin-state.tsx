import { Button } from "@masc-landing/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@masc-landing/ui/components/card";
import { Skeleton } from "@masc-landing/ui/components/skeleton";
import { RefreshCwIcon } from "lucide-react";
import { useTranslations } from "next-intl";

export function AdminHeading({ eyebrow, title, description, badge }: {
  eyebrow: string;
  title: string;
  description?: string;
  badge?: string;
}) {
  return <div className="admin-heading"><p>{eyebrow}</p><div className="admin-heading-title"><h1>{title}</h1>
    {badge && <span className="admin-heading-badge">{badge}</span>}</div>{description && <span>{description}</span>}</div>;
}

export function AdminMetrics({ label, metrics, isPending, isError, errorLabel, retry, retryLabel, locale }: {
  label: string;
  metrics: { label: string; value?: number }[];
  isPending: boolean;
  isError: boolean;
  errorLabel: string;
  retry: () => void;
  retryLabel: string;
  locale: string;
}) {
  if (isError) {
    return <Card className="admin-metrics-error" role="status"><CardContent><span>{errorLabel}</span>
      <Button size="sm" variant="outline" onClick={retry}><RefreshCwIcon aria-hidden="true" />{retryLabel}</Button>
    </CardContent></Card>;
  }

  return <section className="admin-metrics" aria-label={label}><dl className="admin-metrics-grid">
    {metrics.map((metric) => <Card className="admin-metric-card" key={metric.label}><CardContent>
      <dt>{metric.label}</dt>
      <dd>{isPending || metric.value === undefined
        ? <Skeleton className="admin-metric-skeleton" />
        : new Intl.NumberFormat(locale).format(metric.value)}</dd>
    </CardContent></Card>)}
  </dl></section>;
}

export function AdminLoading() {
  const t = useTranslations("Admin.actions");
  return <div className="admin-loading" role="status" aria-label={t("loading")}><Skeleton className="h-12 w-full" /><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /></div>;
}

export function AdminError({ title, description, retry, retryLabel = "Retry" }: { title: string; description: string; retry: () => void; retryLabel?: string }) {
  return <Card className="dashboard-state-card"><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent><p>{description}</p><Button onClick={retry}><RefreshCwIcon aria-hidden="true" />{retryLabel}</Button></CardContent></Card>;
}

export function AdminEmpty({ title, description }: { title: string; description: string }) {
  return <Card className="admin-empty"><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent><p>{description}</p></CardContent></Card>;
}

export function formatDate(value: string | Date, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));
}

export function formatBirthdate(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" })
    .format(new Date(`${value}T00:00:00Z`));
}
