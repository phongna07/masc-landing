import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";

import { defaultLocale, isLocale, localeCookieName } from "./config";

export default getRequestConfig(async ({ requestLocale }) => {
  // The landing page sets its language itself. Reading the cookie there would stop it from being cached.
  const requestedLocale = await requestLocale ?? (await cookies()).get(localeCookieName)?.value;
  const locale = isLocale(requestedLocale) ? requestedLocale : defaultLocale;

  return {
    locale,
    // The competition runs in Vietnam. Without this, times follow the server, which runs in UTC.
    timeZone: "Asia/Ho_Chi_Minh",
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
