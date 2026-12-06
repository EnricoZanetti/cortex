import type { Metadata } from "next";
import { DM_Mono, Instrument_Sans } from "next/font/google";
import { Suspense } from "react";
import "./globals.css";
import { HealthProvider } from "./health";
import { Sidebar } from "./sidebar";

const sans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
});

const mono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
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
