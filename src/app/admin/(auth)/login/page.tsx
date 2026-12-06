import type { Metadata } from "next";
import { LoginForms } from "./login-forms";

export const metadata: Metadata = { title: "כניסה" };

export default function LoginPage() {
  return <LoginForms />;
}
