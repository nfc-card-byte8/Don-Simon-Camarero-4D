import { Suspense } from "react";
import type { Metadata } from "next";
import { Loading } from "@/components/ui";
import DinerMenu from "@/components/diner/DinerMenu";

export const metadata: Metadata = { title: "Carta", robots: { index: false } };

export default function Page({ params }: PageProps<"/m/[token]">) {
  return (
    <Suspense fallback={<Loading />}>
      <DinerMenu params={params} />
    </Suspense>
  );
}
