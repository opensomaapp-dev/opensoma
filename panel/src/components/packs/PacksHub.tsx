"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Boxes, Download, FileCode2, FileText, PackagePlus, Puzzle, Search, Trash2, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { ErrorState } from "@/components/feedback";
import { ImportPackDialog } from "@/components/packs/ImportPackDialog";
import { NewPackDialog } from "@/components/packs/NewPackDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pager, usePaged } from "@/components/ui/pager";
import { Skeleton } from "@/components/ui/skeleton";
import { type Pack, deletePack, exportPack, listPacks } from "@/lib/api";
import { tr } from "@/i18n/text";

/**
 * **Packs** (pestaña de Equipos): una tarjeta por pack del proyecto, con para qué sirve y lo que trae. De acá se crea
 * uno nuevo (una ventana guiada), se importa uno (`.zip` o `.rar`) y se entra a un pack para armarlo: sus agentes,
 * skills, reglas y plantillas, y qué usa cada agente. Después de crear o importar se entra directo al pack.
 */
export function PacksHub() {
  const router = useRouter();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  // (la paleta de comandos y los enlaces de antes abren estas ventanas con ?nuevo=1 / ?importar=1)
  const params = useSearchParams();
  const [creating, setCreating] = useState(params.get("nuevo") === "1");
  const [importing, setImporting] = useState(params.get("importar") === "1");
  const packs = useQuery({ queryKey: ["packs", "hub"], queryFn: () => listPacks({ por_pagina: 100, orden: "name:asc" }) });
  const all = packs.data?.items ?? [];
  const text = q.trim().toLowerCase();
  const shown = text ? all.filter((p) => [p.name, p.description, p.area, p.note].some((x) => x.toLowerCase().includes(text))) : all;
  const { rows, pager } = usePaged(shown, 12);

  const remove = async (p: Pack) => {
    if (!window.confirm(tr("¿Eliminar el pack {name}? Se borra con todo lo que trae (agentes, skills, reglas y plantillas). No se puede deshacer.", { name: p.name }))) return;
    try {
      await deletePack(p.id);
      toast.success(tr("Pack {name} eliminado", { name: p.name }));
      qc.invalidateQueries({ queryKey: ["packs"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr("No se pudo eliminar. Reintentar"));
    }
  };

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 p-4 sm:p-6">
        <header className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold text-ink">{tr("Packs")}</h2>
            <p className="text-ui text-ink-muted">{tr("Un pack enseña un oficio: trae agentes ya escritos, con sus skills, reglas y plantillas. Armá el tuyo o importá uno.")}</p>
          </div>
          <Button variant="secondary" onClick={() => setImporting(true)}>
            <Upload aria-hidden /> {tr("Importar pack")}
          </Button>
          <Button variant="primary" onClick={() => setCreating(true)}>
            <PackagePlus aria-hidden /> {tr("Nuevo pack")}
          </Button>
        </header>

        {all.length > 6 ? (
          <label className="relative block max-w-sm">
            <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Buscar packs")} aria-label={tr("Buscar packs")} className="pl-8" />
          </label>
        ) : null}

        {packs.isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-40 bg-surface-sunk" />
            <Skeleton className="h-40 bg-surface-sunk" />
          </div>
        ) : packs.isError ? (
          <ErrorState description={tr("No se pudo cargar la lista de packs. Reintentar")} onRetry={() => packs.refetch()} />
        ) : !all.length ? (
          <section className="flex flex-col items-center gap-3 rounded-container border border-dashed border-line-strong bg-panel px-6 py-12 text-center">
            <Boxes size={28} className="text-accent" aria-hidden />
            <h3 className="text-[15px] font-semibold text-ink">{tr("Todavía no hay packs")}</h3>
            <p className="max-w-md text-ui text-ink-muted">{tr("Creá uno desde cero (te guiamos en tres pasos) o importá uno que te hayan pasado.")}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={() => setCreating(true)}>
                <PackagePlus aria-hidden /> {tr("Nuevo pack")}
              </Button>
              <Button variant="secondary" onClick={() => setImporting(true)}>
                <Upload aria-hidden /> {tr("Importar pack")}
              </Button>
            </div>
          </section>
        ) : !shown.length ? (
          <p className="rounded-container border border-line bg-panel px-4 py-8 text-center text-ui text-ink-muted">{tr("Ningún pack coincide con la búsqueda.")}</p>
        ) : (
          <>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {rows.map((p) => (
                <li key={p.id} className="flex flex-col rounded-container border border-line bg-panel transition-colors hover:border-line-strong">
                  <button type="button" onClick={() => router.push(`/packs/${p.id}`)} className="flex flex-1 flex-col gap-2 p-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex size-9 items-center justify-center rounded-md border border-line bg-surface-sunk text-accent">
                        <Boxes size={18} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{p.name}</span>
                      {p.version ? <span className="rounded-full border border-line px-2 py-0.5 font-mono text-[11px] text-ink-muted">v{p.version.replace(/^v/i, "")}</span> : null}
                    </span>
                    <span className="line-clamp-2 min-h-[2.6em] text-ui text-ink-muted">{p.description || firstLine(p.note) || tr("Sin descripción")}</span>
                    {p.area ? <span className="w-fit rounded bg-surface-sunk px-1.5 py-0.5 text-[11px] text-ink-muted">{p.area}</span> : null}
                    <span className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-1 text-meta text-ink-muted">
                      <Count icon={Bot} n={p.agents.length} text={tr("{n, plural, one {# agente} other {# agentes}}", { n: p.agents.length })} />
                      <Count icon={Puzzle} n={p.skills.length} text={tr("{n, plural, one {# skill} other {# skills}}", { n: p.skills.length })} />
                      <Count icon={FileText} n={p.rules.length} text={tr("{n, plural, one {# regla} other {# reglas}}", { n: p.rules.length })} />
                      <Count icon={FileCode2} n={p.templates.length} text={tr("{n, plural, one {# plantilla} other {# plantillas}}", { n: p.templates.length })} />
                      <Count icon={Users} n={p.teams.length} text={tr("{n, plural, one {# equipo} other {# equipos}}", { n: p.teams.length })} />
                    </span>
                  </button>
                  <div className="flex items-center justify-between gap-1 border-t border-line px-2 py-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      title={tr("Baja el pack como archivo para pasarlo a otro proyecto u otra persona")}
                      onClick={async () => {
                        try {
                          await exportPack(p.id);
                          toast.success(tr("Pack exportado"));
                        } catch (err) {
                          toast.error(err instanceof Error ? err.message : tr("No se pudo exportar. Reintentar"));
                        }
                      }}
                    >
                      <Download aria-hidden /> {tr("Exportar")}
                    </Button>
                    <Button variant="ghost" size="sm" className="text-danger hover:text-danger" onClick={() => remove(p)}>
                      <Trash2 aria-hidden /> {tr("Eliminar")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <Pager {...pager} label={tr("Páginas de packs")} />
          </>
        )}
      </div>

      <NewPackDialog open={creating} onOpenChange={setCreating} packs={all} onCreated={(p) => router.push(`/packs/${p.id}`)} />
      {/* Después de importar se entra al pack: ahí está todo lo que trajo, acomodado */}
      <ImportPackDialog
        open={importing}
        onOpenChange={setImporting}
        onImported={(p) => {
          qc.invalidateQueries({ queryKey: ["packs"] });
          router.push(`/packs/${p.id}?nuevo=1`);
        }}
      />
    </div>
  );
}

const firstLine = (s: string) => s.split(/\r?\n/)[0].trim();

function Count({ icon: Icon, n, text }: { icon: typeof Bot; n: number; text: string }) {
  return (
    <span className={n ? "inline-flex items-center gap-1" : "inline-flex items-center gap-1 text-ink-faint"}>
      <Icon size={12} aria-hidden /> <span className="tabular-nums">{text}</span>
    </span>
  );
}
