import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "IMAGO Search — Coding Challenge",
  description: "Lightweight search over messy IMAGO media metadata. Custom in-memory BM25.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
