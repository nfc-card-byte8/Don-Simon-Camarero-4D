import type { Metadata } from "next";
import LoginForm from "@/components/staff/LoginForm";

export const metadata: Metadata = { title: "Acceso personal", robots: { index: false } };

export default function Page() {
  return <LoginForm />;
}
