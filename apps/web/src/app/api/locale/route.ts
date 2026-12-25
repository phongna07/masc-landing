import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import { homePath, isLocale, localeCookieName, locales } from "@/i18n/config";
import { localPath } from "@/lib/login-destination";

const oneYearInSeconds = 60 * 60 * 24 * 365;

export async function GET(request: NextRequest) {
  const locale = request.nextUrl.searchParams.get("locale") ?? undefined;
  const returnTo = localPath(request.nextUrl.searchParams.get("returnTo")) ?? "/";

  if (typeof locale !== "string" || !isLocale(locale)) {
    return NextResponse.redirect(new URL(returnTo, request.url));
  }

  const cookieStore = await cookies();
  cookieStore.set(localeCookieName, locale, {
    httpOnly: true,
    maxAge: oneYearInSeconds,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });

  const destination = new URL(returnTo, request.url);
  if (locales.some((candidate) => homePath(candidate) === destination.pathname)) destination.pathname = homePath(locale);
  return NextResponse.redirect(destination);
}
