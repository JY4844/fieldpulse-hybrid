import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FieldPulse Hybrid — Offline-First Field Triage & Speculative Cloud Reconciliation",
  description:
    "Connectivity-adaptive hybrid AI command console powered by Firebase AI Logic, Chrome Built-in AI (Gemini Nano), and Firebase App Check.",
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
