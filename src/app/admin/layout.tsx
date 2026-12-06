import type { Metadata, Viewport } from "next";
import { connection } from "next/server";

/*
 * Admin console root. Rendered per request (never prerendered) so the per-request CSP
 * nonce set by src/proxy.ts reaches every script tag, and nothing session-related is
 * ever cached. Each page still authorizes itself through requireAdmin().
 */
export const instant = false;

export const metadata: Metadata = {
  title: { default: "ניהול FITFLOW", template: "%s · ניהול FITFLOW" },
  robots: { index: false, follow: false, nocache: true },
};

export const viewport: Viewport = { themeColor: "#0b0b0d" };

export default async function AdminRootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return <div className="admin min-h-dvh text-[15px]">{children}</div>;
}
