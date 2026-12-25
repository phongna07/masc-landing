import { Toaster } from "@masc-landing/ui/components/sonner";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import localFont from "next/font/local";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import NextTopLoader from "nextjs-toploader";
import PrivateAnalytics from "@/components/private-analytics";

import "../index.css";
import { homePath, type Locale } from "@/i18n/config";
import PageMessages, { commonNamespaces } from "@/i18n/page-messages";
import { siteUrl } from "@/lib/site";

const castela = localFont({
  src: "../assets/BHNCastelaMolgateRegular.woff2",
  variable: "--font-castela",
  display: "swap",
  weight: "400",
});

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  variable: "--font-inter",
  display: "swap",
});

export async function rootMetadata(locale: Locale): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "Metadata" });
  const title = t("title");
  const description = t("description");

  return {
    metadataBase: new URL(siteUrl),
    title: { default: title, template: "%s | MASC 2026" },
    description,
    openGraph: {
      type: "website",
      url: homePath(locale),
      siteName: "Marketing All-Star Challenge",
      locale: locale === "vi" ? "vi_VN" : "en_US",
      title,
      description,
      images: [
        {
          url: "/preview.png",
          width: 1200,
          height: 630,
          alt: title,
          type: "image/png",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: ["/preview.png"],
    },
  };
}

export const viewport: Viewport = {
  themeColor: "#07070a",
};

/** The page around every page. Each group of pages decides which language it is in. */
export default async function RootDocument({ locale, children }: Readonly<{ locale: Locale; children: React.ReactNode }>) {
  const t = await getTranslations({ locale, namespace: "Metadata" });

  return (
    <html lang={locale} className={`${castela.variable} ${inter.variable}`}>
      <body>
        <a className="skip-link" href="#main-content">{t("skipToContent")}</a>
        <NextTopLoader color="linear-gradient(90deg, var(--violet), #f5d078, var(--ember))" height={2} showSpinner={false}></NextTopLoader>
        <NextIntlClientProvider messages={{}}>
          <PageMessages namespaces={commonNamespaces}>
            {children}
            <Toaster richColors position="bottom-right" />
          </PageMessages>
        </NextIntlClientProvider>
        <PrivateAnalytics />
      </body>
    </html>
  );
}
