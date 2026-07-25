import type { Metadata, Viewport } from "next";
import "./globals.css";
import "../game/ui/ui.css";

export const metadata: Metadata = {
  title: "Harborline — Build the city on the water's edge",
  description:
    "Harborline is a browser-based city builder. Lay roads, zone neighbourhoods, keep the lights on and watch a harbour city grow.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#0a1119",
  colorScheme: "dark",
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
