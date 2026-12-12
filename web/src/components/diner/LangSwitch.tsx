"use client";
import type { Lang } from "@/lib/i18n";

export function LangSwitch({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  return (
    <div className="flex rounded-full border border-line bg-paper p-0.5 text-xs font-semibold">
      {(["es", "en"] as const).map((l) => (
        <button
          key={l}
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          className={`rounded-full px-2.5 py-1 uppercase ${lang === l ? "bg-ink text-white" : "text-muted"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
