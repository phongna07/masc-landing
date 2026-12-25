"use client";

import type { HomeCountdownInput } from "@masc-landing/api/home-countdown-settings";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

export type CountdownConfig = {
  openAt: string;
  closeAt: string;
  copy: HomeCountdownInput["en"];
};

/** Starts from the server's time, so the first page already shows the right state. */
export default function DeadlineCountdown({ config, initialNow }: { config: CountdownConfig; initialNow: number }) {
  const t = useTranslations("Home.countdown");
  const [now, setNow] = useState(initialNow);

  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const openAt = new Date(config.openAt).getTime();
  const closeAt = new Date(config.closeAt).getTime();
  const isBeforeOpen = now < openAt;
  const isClosed = now >= closeAt;
  const activeTarget = isBeforeOpen ? openAt : closeAt;
  const remaining = Math.max(0, activeTarget - now);
  const days = Math.floor(remaining / 86_400_000);
  const hours = Math.floor((remaining / 3_600_000) % 24);
  const minutes = Math.floor((remaining / 60_000) % 60);
  const seconds = Math.floor((remaining / 1000) % 60);

  return (
    <div className="deadline-panel">
      {/* Announced when the deadline changes state, not every second. */}
      <p aria-live="polite">{isClosed ? config.copy.applications : isBeforeOpen ? config.copy.opensIn : config.copy.closesIn}</p>
      {isClosed ? (
        <strong className="deadline-status">{config.copy.closed}</strong>
      ) : (
        <div className="countdown" role="timer" aria-live="off" aria-label={t("aria", { days, hours, minutes, seconds })}>
          <TimeUnit value={days} label={t("days")} />
          <TimeUnit value={hours} label={t("hours")} />
          <TimeUnit value={minutes} label={t("minutes")} />
          <TimeUnit value={seconds} label={t("seconds")} />
        </div>
      )}
    </div>
  );
}

function TimeUnit({ value, label }: { value: number; label: string }) {
  return (
    <span>
      <strong>{String(value).padStart(2, "0")}</strong>
      <small>{label}</small>
    </span>
  );
}
