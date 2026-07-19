import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SkipTrace Pro — Bank Debt Collection",
  description: "Professional skip tracing tool for bank-facing debt collection operations",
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
