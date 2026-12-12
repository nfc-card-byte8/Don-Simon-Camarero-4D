import { Suspense } from "react";
import type { Metadata } from "next";
import { Loading } from "@/components/ui";
import DinerOrderStatus from "@/components/diner/DinerOrderStatus";

export const metadata: Metadata = { title: "Tu pedido", robots: { index: false } };

export default function Page({ params }: PageProps<"/m/[token]/pedido/[orderId]">) {
  return (
    <Suspense fallback={<Loading />}>
      <DinerOrderStatus params={params} />
    </Suspense>
  );
}
