import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import { Source_Sans_3 } from "next/font/google";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const source = Source_Sans_3({ subsets: ["latin"], variable: "--font-source" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "CaseHorizon: how long Indian courts take",
  description:
    "Time from registration to decision across India's High Courts, recent Supreme Court judgments, and court news and video. Built from public records. No login.",
  alternates: { canonical: "/" },
  openGraph: { siteName: "CaseHorizon", type: "website", locale: "en_IN", url: "/" },
  twitter: { card: "summary_large_image" },
  // Dark-mode extensions repaint the page black; this asks them not to.
  other: { "darkreader-lock": "true" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Browser extensions add attributes to <html> and <body> before React loads.
  return (
    <html lang="en-IN" className={source.variable} suppressHydrationWarning>
      <body className="min-h-screen antialiased selection:bg-accent/20" suppressHydrationWarning>
        {children}
        {/* Vercel only: the script does not exist on GitHub Pages. */}
        {process.env.VERCEL && <Analytics />}
      </body>
    </html>
  );
}
