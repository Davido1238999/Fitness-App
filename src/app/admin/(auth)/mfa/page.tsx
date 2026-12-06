import type { Metadata } from "next";
import { MfaFlow } from "./mfa-flow";

export const metadata: Metadata = { title: "אימות דו-שלבי" };

export default function MfaPage() {
  return <MfaFlow />;
}
