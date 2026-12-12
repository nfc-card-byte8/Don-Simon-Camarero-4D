import { Suspense } from "react";
import type { Metadata } from "next";
import { Loading } from "@/components/ui";
import { StaffShell } from "@/components/staff/StaffShell";

export const metadata: Metadata = { title: "Panel", robots: { index: false } };

export default function PanelLayout({ children }: LayoutProps<"/panel">) {
  return (
    <Suspense fallback={<Loading />}>
      <StaffShell roles={["cashier", "owner", "admin"]}>{children}</StaffShell>
    </Suspense>
  );
}
