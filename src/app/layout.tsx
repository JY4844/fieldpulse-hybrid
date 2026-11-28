import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FieldPulse Hybrid — Dual-Scale Offline-First AI (Personal & Sovereign)",
  description:
    "Connectivity-adaptive hybrid AI command console powered by Firebase AI Logic, Chrome Built-in AI (Gemini Nano), Firebase App Check, and AES-256-GCM air-gap transfer.",
  manifest: "./manifest.json",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
