import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, IBM_Plex_Sans_Hebrew } from "next/font/google";
import "./globals.css";
import { SmoothScroll } from "@/components/shell/SmoothScroll";

const plex = IBM_Plex_Sans_Hebrew({
  variable: "--font-plex",
  subsets: ["hebrew", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

const barlow = Barlow_Condensed({
  variable: "--font-numerals",
  subsets: ["latin"],
  weight: ["600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "FITFLOW",
  description: "ניהול אישי של תזונה, אימונים והתקדמות",
  applicationName: "FITFLOW",
  appleWebApp: { capable: true, title: "FITFLOW", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="he" dir="rtl" className={`${plex.variable} ${barlow.variable} h-full antialiased`}>
      <body className="min-h-full">
        <SmoothScroll>{children}</SmoothScroll>
      </body>
    </html>
  );
}
