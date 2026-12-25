import "@masc-landing/env/web";
import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const origin = (value: string | undefined) => value && URL.canParse(value) ? new URL(value).origin : "";
const storage = "https://*.r2.cloudflarestorage.com";

/** Browsers report what this policy would block to /api/csp-report. Enforce it once the reports are clean. */
const reportedPolicy = [
  "default-src 'self'",
  // Next.js starts pages with inline scripts, and motion and editor components set inline styles.
  `script-src 'self' 'unsafe-inline' https://va.vercel-scripts.com${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://wsrv.nl ${storage}`,
  "font-src 'self'",
  `connect-src 'self' ${storage} ${origin(process.env.PDF_EXPORTER_URL)}`,
  `frame-src 'self' blob: ${storage}`,
  "report-uri /api/csp-report",
].map((directive) => directive.trim()).join("; ");

const securityHeaders = [
  // These parts are enforced: nothing on the site needs framing, plugins or another base address.
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
  { key: "Content-Security-Policy-Report-Only", value: reportedPolicy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The entrance check-in page scans tickets with the camera.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  typedRoutes: true,
  reactCompiler: true,
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: securityHeaders }],
  // The Vietnamese landing page is the default. Visitors who chose English go to theirs.
  redirects: async () => [{ source: "/", has: [{ type: "cookie", key: "locale", value: "en" }], destination: "/en", permanent: false }],
  serverExternalPackages: ["sharp"],
  outputFileTracingRoot: path.resolve(__dirname, "../.."),
  outputFileTracingIncludes: {
    // Trace each @img package's real directory. A broad sharp-* glob also
    // follows libvips symlinks inside native packages, which Vercel rejects.
    "/*": [
      "../../node_modules/.pnpm/@img+sharp-{darwin,linux,linuxmusl,win32}-*/node_modules/@img/sharp-{darwin,linux,linuxmusl,win32}-*/lib/**/*",
      "../../node_modules/.pnpm/@img+sharp-libvips-*/node_modules/@img/sharp-libvips-*/lib/**/*",
      "../../packages/api/src/tickets/fonts/*.ttf",
    ],
  },
};

const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);
