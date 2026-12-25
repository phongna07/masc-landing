export const locales = ["en", "vi"] as const;
export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "vi";
export const localeCookieName = "locale";

export function isLocale(value: string | undefined): value is Locale {
  return locales.some((locale) => locale === value);
}

/** The landing page has its own address in each language. Other pages keep one address and follow the cookie. */
export function homePath(locale: Locale) {
  return locale === "en" ? "/en" : "/";
}
