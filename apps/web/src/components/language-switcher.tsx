"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@masc-landing/ui/components/dropdown-menu";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import type { Locale } from "@/i18n/config";

export default function LanguageSwitcher() {
  const activeLocale = useLocale() as Locale;
  // Read when the menu opens, so ticket codes, filters and other address details are kept.
  const [returnTo, setReturnTo] = useState("/");
  const t = useTranslations("LanguageSwitcher");
  const localeHref = (locale: Locale) =>
    `/api/locale?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}`;
  const activeLabel = activeLocale === "en" ? t("english") : t("vietnamese");

  return (
    <DropdownMenu onOpenChange={(open) => {
      if (open) setReturnTo(`${window.location.pathname}${window.location.search}${window.location.hash}`);
    }}>
      <DropdownMenuTrigger
        className="language-trigger"
        aria-label={`${activeLabel} – ${t("label")}`}
      >
        <span className="language-name">{activeLabel}</span>
        <span className="language-code" aria-hidden="true">{activeLocale.toUpperCase()}</span>
        <ChevronDownIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="language-menu">
        <DropdownMenuItem render={<a href={localeHref("en")} />}>
          {t("english")}
          {activeLocale === "en" && <CheckIcon className="language-check" aria-hidden="true" />}
        </DropdownMenuItem>
        <DropdownMenuItem render={<a href={localeHref("vi")} />}>
          {t("vietnamese")}
          {activeLocale === "vi" && <CheckIcon className="language-check" aria-hidden="true" />}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
