import type { Metadata } from "next";
import fotos from "@/lib/fotos-wikimedia.json";

export const metadata: Metadata = { title: "Créditos de las fotos", robots: { index: false } };

/** Atribución de las fotos libres (Wikimedia Commons) que exige su licencia CC BY / CC BY-SA. */
export default function Page() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-8 text-sm">
      <h1 className="mb-2 text-xl font-semibold">Créditos de las fotos · Photo credits</h1>
      <p className="mb-4 text-muted">
        Algunas fotos de la carta son ilustrativas, de Wikimedia Commons, con licencia libre. Some menu photos are
        illustrative, from Wikimedia Commons, under free licences.
      </p>
      <ul className="space-y-1.5">
        {fotos.map((f) => (
          <li key={f.product}>
            <b>{f.product}</b>: <a className="underline" href={f.page} target="_blank" rel="noreferrer">{f.file.replace(/^File:/, "")}</a>
            {f.author ? `, ${f.author}` : ""} ·{" "}
            {f.license_url ? <a className="underline" href={f.license_url} target="_blank" rel="noreferrer">{f.license}</a> : f.license}
          </li>
        ))}
      </ul>
    </main>
  );
}
