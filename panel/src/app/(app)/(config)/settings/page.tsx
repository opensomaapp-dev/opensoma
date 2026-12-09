"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { usePreferences } from "@/components/layout/preferences-provider";
import { OpensomaRepo } from "@/components/project/OpensomaRepo";

type Idioma = "es" | "en" | "sistema";

const choice = (on: boolean) =>
  `h-control rounded px-3 text-ui ${on ? "bg-accent text-white" : "border border-line-strong bg-surface text-ink"}`;

export default function ConfiguracionPage() {
  const { theme, density, setTheme, setDensity } = usePreferences();
  const t = useTranslations("Settings");
  const locale = useLocale();
  const qc = useQueryClient();
  const [saving, setSaving] = useState<Idioma | null>(null);
  const idiomaQ = useQuery({
    queryKey: ["preferences", "language"],
    queryFn: async () => ((await (await fetch("/api/preferences/language")).json()) as { idioma: Idioma }).idioma,
  });
  const idioma = idiomaQ.data ?? null;

  // El idioma se guarda en las preferencias de la persona (las mismas de opensoma); refresh vuelve a pedir la página al
  // servidor, que la arma con el idioma nuevo, y opensoma rearma su menú y su inicio
  async function chooseLanguage(next: Idioma) {
    setSaving(next);
    try {
      const res = await fetch("/api/preferences/language", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idioma: next }) });
      if (!res.ok) throw new Error(((await res.json()) as { message?: string }).message ?? t("language.error"));
      qc.setQueryData(["preferences", "language"], next);
      // Dentro de la app, opensoma vuelve a levantar el panel en el idioma nuevo; con `next dev` (sin la app), se recarga la página
      if (window.studio?.idiomaCambiado) await window.studio.idiomaCambiado();
      else window.location.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="h-full overflow-y-auto p-4">
      <div className="mx-auto max-w-[640px] space-y-6 rounded-lg border border-line bg-panel p-4">
        <section className="space-y-3">
          <h2 className="text-[18px] font-semibold leading-[26px] text-ink">{t("language.title")}</h2>
          <div className="h-px bg-line" />
          <fieldset className="space-y-2">
            <legend className="text-ui text-ink-muted">{t("language.legend")}</legend>
            <div className="flex flex-wrap gap-2">
              {(["es", "en", "sistema"] as const).map((id) => (
                <button key={id} type="button" disabled={saving !== null} onClick={() => chooseLanguage(id)} className={choice(idioma === id)} aria-pressed={idioma === id}>
                  {t(`language.options.${id}`)}
                </button>
              ))}
            </div>
            <p className="text-meta text-ink-faint">{t("language.help", { current: t(`language.names.${locale === "en" ? "en" : "es"}`) })}</p>
          </fieldset>
        </section>

        <section className="space-y-3">
          <h2 className="text-[18px] font-semibold leading-[26px] text-ink">{t("appearance.title")}</h2>
          <div className="h-px bg-line" />
          <fieldset className="space-y-2">
            <legend className="text-ui text-ink-muted">{t("appearance.theme")}</legend>
            <div className="flex gap-2">
              <button type="button" onClick={() => setTheme("light")} className={choice(theme === "light")}>
                {t("appearance.light")}
              </button>
              <button type="button" onClick={() => setTheme("dark")} className={choice(theme === "dark")}>
                {t("appearance.dark")}
              </button>
            </div>
            <p className="text-meta text-ink-faint">{t("appearance.themeHelp")}</p>
          </fieldset>
        </section>

        <section className="space-y-3">
          <h2 className="text-[18px] font-semibold leading-[26px] text-ink">{t("density.title")}</h2>
          <div className="h-px bg-line" />
          <fieldset className="space-y-2">
            <legend className="text-ui text-ink-muted">{t("density.legend")}</legend>
            <div className="flex gap-2">
              <button type="button" onClick={() => setDensity("compact")} className={choice(density === "compact")}>
                {t("density.compact")}
              </button>
              <button type="button" onClick={() => setDensity("comfortable")} className={choice(density === "comfortable")}>
                {t("density.comfortable")}
              </button>
            </div>
            <p className="text-meta text-ink-faint">{t("density.help")}</p>
          </fieldset>
        </section>

        <OpensomaRepo />
      </div>
    </div>
  );
}
