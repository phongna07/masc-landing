"use client";

import { useEffect } from "react";

import { defaultLocale, type Locale, localeCookieName } from "@/i18n/config";
import { startHomeAnimations } from "./home-animations";

/** Adds the landing page's scroll behaviour. The page is complete without it. */
export default function HomeEffects({ locale }: { locale: Locale }) {
  useEffect(() => {
    // Someone who follows a link to the English page also gets the login page in English. The language
    // menu's own cookie is hidden from scripts and cannot be replaced here, so a choice made there stays.
    // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is not available in every browser.
    if (locale !== defaultLocale) document.cookie = `${localeCookieName}=${locale}; path=/; samesite=lax`;
  }, [locale]);

  useEffect(() => {
    const header = document.querySelector<HTMLElement>(".site-header");
    const updateHeader = () => header?.classList.toggle("is-scrolled", window.scrollY > 80);
    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });

    const page = document.querySelector<HTMLElement>(".landing-page");
    const stop = page && !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? startHomeAnimations(page) : undefined;
    return () => {
      window.removeEventListener("scroll", updateHeader);
      stop?.();
    };
  }, []);

  return null;
}
