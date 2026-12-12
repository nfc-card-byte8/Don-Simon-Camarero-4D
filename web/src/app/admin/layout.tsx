import { Suspense } from "react";
import type { Metadata } from "next";
import { Loading } from "@/components/ui";
import { StaffShell } from "@/components/staff/StaffShell";

export const metadata: Metadata = { title: "Administración", robots: { index: false } };

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<Loading />}>
      <StaffShell roles={["admin"]}>{children}</StaffShell>
    </Suspense>
  );
}
