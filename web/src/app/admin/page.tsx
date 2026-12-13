"use client";
import { StaffManager } from "@/components/staff/StaffManager";
import { PageHeader } from "@/components/ui";

export default function Page() {
  return (
    <div>
      <PageHeader title="Soporte técnico · Personal" subtitle="Panel interno para nosotros. Altas de administrador, cajeros y otras cuentas de soporte técnico." />
      <StaffManager roles={["cashier", "owner", "admin"]} />
    </div>
  );
}
