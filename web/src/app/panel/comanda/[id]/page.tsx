import { Suspense } from "react";
import { Loading } from "@/components/ui";
import Comanda from "@/components/staff/Comanda";

export default function Page({ params }: PageProps<"/panel/comanda/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Comanda params={params} />
    </Suspense>
  );
}
