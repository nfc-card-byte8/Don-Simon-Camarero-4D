"use client";
import { StaffManager } from "@/components/staff/StaffManager";
import { PageHeader } from "@/components/ui";

export default function Page() {
  return (
    <div>
      <PageHeader title="Administración · Personal" subtitle="Panel interno para nosotros. Altas de dueño, cajeros y otros administradores." />
      <StaffManager roles={["cashier", "owner", "admin"]} />
    </div>
  );
}
