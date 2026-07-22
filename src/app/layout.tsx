import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI SimCity Benchmark Starter",
  description: "Starter project for a browser-based SimCity-inspired AI coding benchmark.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
