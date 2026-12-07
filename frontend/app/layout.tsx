import type { Metadata } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import "./globals.css";
import { HealthProvider } from "./health";
import { Sidebar } from "./sidebar";

// Self-hosted rather than next/font/google, which downloads the files during `next build`:
// a Google Fonts timeout on the build machine then fails the whole deploy.
// Files from Fontsource (OFL-1.1), Latin subset only.
const sans = localFont({
  src: "./fonts/instrument-sans-latin-wght-normal.woff2",
  weight: "400 700",
  variable: "--font-sans",
});

const mono = localFont({
  src: [
    { path: "./fonts/dm-mono-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/dm-mono-latin-500-normal.woff2", weight: "500" },
  ],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "Cortex: Knowledge Base",
  description:
    "Ask questions in natural language, and manage the documents the assistant searches.",
};

export const viewport = {
  themeColor: "#161c1a",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // Browser extensions add attributes to <html> before hydration; that is not ours to fix.
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <body>
        <HealthProvider>
          <div className="app">
            {/* The sidebar reads the URL's tag filter; Suspense keeps the pages static. */}
            <Suspense fallback={<aside className="side" />}>
              <Sidebar />
            </Suspense>
            {children}
          </div>
        </HealthProvider>
      </body>
    </html>
  );
}
