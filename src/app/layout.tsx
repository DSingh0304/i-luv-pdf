import type { Metadata, Viewport } from "next";
import { Instrument_Sans, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import "./globals.css";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://pdfs.ysinghc.in";
const RAW_ADSENSE_ID = process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID?.trim() || "";
const ADSENSE_CLIENT_ID = /^ca-pub-\d{16}$/.test(RAW_ADSENSE_ID)
  ? RAW_ADSENSE_ID
  : "";

const CONSENT_DEFAULT_SCRIPT = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',wait_for_update:500});`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "I-Luv-PDF | Fast, Privacy-First PDF & Image Tools",
    template: "%s | I-Luv-PDF",
  },
  description:
    "39 free PDF and image tools plus an AI assistant running privately in your browser on Cloudflare Serverless. Merge, split, compress, convert, OCR, redact, resize, and strip EXIF with zero uploads.",
  keywords: [
    "free pdf tools",
    "merge pdf",
    "compress pdf",
    "split pdf",
    "pdf to word",
    "image converter",
    "compress image",
    "strip exif metadata",
    "client side pdf editor",
    "ai pdf assistant",
  ],
  authors: [{ name: "Yuvraj & Deep" }],
  creator: "Yuvraj & Deep",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    siteName: "I-Luv-PDF",
    title: "I-Luv-PDF | Fast, Privacy-First PDF & Image Tools",
    description:
      "39 free browser-native PDF and image tools with an AI assistant. Zero file uploads, zero paywalls.",
    url: "/",
    images: [{ url: "/icon.svg", width: 512, height: 512, alt: "I-Luv-PDF" }],
  },
  twitter: {
    card: "summary",
    title: "I-Luv-PDF | Fast, Privacy-First PDF & Image Tools",
    description:
      "39 free browser-native PDF and image tools with an AI assistant. Zero file uploads.",
  },
  ...(ADSENSE_CLIENT_ID
    ? { other: { "google-adsense-account": ADSENSE_CLIENT_ID } }
    : {}),
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0f19" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${instrumentSans.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        {ADSENSE_CLIENT_ID && (
          <>
            <script
              dangerouslySetInnerHTML={{ __html: CONSENT_DEFAULT_SCRIPT }}
            />
            <script
              async
              src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT_ID}`}
              crossOrigin="anonymous"
            />
          </>
        )}
      </head>
      <body className="min-h-dvh antialiased">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
