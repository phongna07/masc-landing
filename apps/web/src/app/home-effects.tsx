"use client";

import { useEffect } from "react";

import { startHomeAnimations } from "./home-animations";

/** Adds the landing page's scroll behaviour. The page is complete without it. */
export default function HomeEffects() {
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
