import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "I-Luv-PDF — Fast, Privacy-First PDF Tools",
  description:
    "Merge, split, compress, convert, and edit PDFs directly in your browser on Cloudflare Serverless.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
