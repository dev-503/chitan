import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "دستیار شیشه‌ای", description: "چت‌بات هوش مصنوعی با پشتیبانی انسانی" };
export const viewport: Viewport = { themeColor: "#050506", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <head>
        <link rel="preload" href="/fonts/arad.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>{children}</body>
    </html>
  );
}
