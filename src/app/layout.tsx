import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Metrovale — City Builder",
  description:
    "Metrovale is a polished browser-based city-building game. Zone districts, lay roads, manage power and keep your bay-side citizens happy.",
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
