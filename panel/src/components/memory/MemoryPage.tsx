"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Boxes, Brain, FolderTree, List, Network, Orbit, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Loading } from "@/components/feedback/Loading";
import { BrainGraph, type BrainLink, type BrainNode } from "./BrainGraph";
import { ArchitectureView } from "./ArchitectureView";
import { ALTO_GRAFICO, PANTALLA_COMPLETA } from "./ZoomControls";
import { ExploreView } from "./ExploreView";
import { GalaxyView } from "./GalaxyView";
import { type GalaxyTarget, type Note, FILE_KIND, colorOf, getJson, fmt as n } from "./brain-shared";
import { tr, dateLocale } from "@/i18n/text";
type Area = {
  id: string;
  files: number;
  symbols: number;
  lines: number;
  kind: string;
  reads: number;
  notes: number;
};
type Graph = {
  files: number;
  steps: number;
  memory: number;
  looseNotes: number;
  areas: Area[];
  links: BrainLink[];
};
type AreaFile = {
  path: string;
  name: string;
  kind: string;
  lang: string | null;
  lines: number;
  reads: number;
  symbols: { name: string; kind: string; line: number }[];
  moreSymbols: number;
};
type AreaDetail = {
  area: string;
  total: number;
  files: AreaFile[];
  links: BrainLink[];
  notes: Note[];
};

const KIND: Record<string, { label: string; cls: string }> = {
  dato: { label: tr("Dato"), cls: "border-line-strong text-ink-muted" },
  decision: { label: tr("Decisión"), cls: "border-accent text-accent-text" },
  trampa: { label: tr("Ojo"), cls: "border-warn text-warn" },
  comando: { label: tr("Comando"), cls: "border-ok text-ok" },
};

type View = "cerebro" | "arquitectura" | "explorar" | "galaxia" | "notas";
const VIEWS = [
  ["cerebro", tr("Cerebro"), Network],
  ["arquitectura", tr("Arquitectura"), Boxes],
  ["explorar", tr("Explorar"), FolderTree],
  ["galaxia", tr("Galaxia"), Orbit],
  ["notas", tr("Notas"), List],
] as const;

/**
 * Memoria del proyecto: lo que opensoma les da a los agentes (el mapa y la memoria), en varias vistas.
 * - **Cerebro**: las áreas como neuronas que brillan según cuánto las leyeron los agentes, unidas por lo que se leyó junto.
 * - **Arquitectura**: las áreas como bloques sobre un plano, unidas por cuánto usa cada una a la otra.
 * - **Explorar**: un archivo con lo que define, su contenido, quién lo usa y hasta dónde llega un cambio.
 * - **Galaxia**: una definición en el centro, quién la usa y qué usa, por capas.
 * - **Notas**: lo que anotaron con `recordar`, para buscar y borrar lo que quedó viejo.
 */
export function MemoryPage() {
  const [view, setView] = useState<View>("cerebro");
  const [area, setArea] = useState<string | null>(null);
  const [explore, setExplore] = useState<{
    prefix: string;
    file: string | null;
  }>({ prefix: "", file: null });
  const [galaxy, setGalaxy] = useState<GalaxyTarget | null>(null);
  const openFile = (file: string) => (setExplore({ prefix: "", file }), setView("explorar"));
  return (
    <div className="h-full overflow-y-auto">
      <div className="flex flex-col gap-4 p-4 sm:p-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-[22px] font-semibold text-ink">
              <Brain size={22} className="text-accent" aria-hidden /> {tr("Memoria del equipo")}
            </h1>
            <p className="mt-1 max-w-3xl text-ui text-ink-muted">
              {tr("El cerebro que opensoma les da a los agentes: el mapa del proyecto (qué hay en cada archivo y dónde) y lo que fueron aprendiendo y anotaron para el resto. Cada paso lo usa para no volver a averiguarlo.")}
            </p>
          </div>
          <div className="flex flex-wrap rounded-control border border-line bg-panel p-0.5" role="tablist" aria-label={tr("Vista")}>
            {VIEWS.map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={view === id}
                onClick={() => setView(id)}
                className={cn(
                  "flex items-center gap-1.5 rounded-[3px] px-3 py-1 text-ui transition-colors",
                  view === id ? "bg-accent-tint text-accent-text" : "text-ink-muted hover:text-ink",
                )}
              >
                <Icon size={14} aria-hidden /> {label}
              </button>
            ))}
          </div>
        </header>
        {view === "cerebro" ? <BrainView onArea={setArea} /> : null}
        {view === "arquitectura" ? (
          <ArchitectureView onOpenArea={setArea} onExplore={(prefix) => (setExplore({ prefix, file: null }), setView("explorar"))} />
        ) : null}
        {view === "explorar" ? (
          <ExploreView
            prefix={explore.prefix}
            file={explore.file}
            onFile={(file) => setExplore((e) => ({ ...e, file }))}
            onGalaxy={(t) => (setGalaxy(t), setView("galaxia"))}
          />
        ) : null}
        {view === "galaxia" ? <GalaxyView target={galaxy} onTarget={setGalaxy} onOpenFile={openFile} /> : null}
        {view === "notas" ? <NotesView /> : null}
        {area ? <AreaSheet area={area} onClose={() => setArea(null)} onOpenFile={(f) => (setArea(null), openFile(f))} /> : null}
      </div>
    </div>
  );
}

function useForget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/memory?id=${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.message ?? tr("No se pudo borrar"));
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["memoria"] });
      qc.invalidateQueries({ queryKey: ["cerebro"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });
}

function BrainView({ onArea }: { onArea: (id: string) => void }) {
  const graph = useQuery({
    queryKey: ["cerebro", "grafo"],
    queryFn: () => getJson<Graph>("/api/memory/brain"),
    refetchInterval: 60_000,
  });
  const g = graph.data;

  const nodes = useMemo<BrainNode[]>(() => {
    if (!g) return [];
    const maxReads = Math.max(1, ...g.areas.map((a) => a.reads));
    return g.areas.map((a) => ({
      id: a.id,
      label: a.id.split("/").pop() ?? a.id,
      size: a.files,
      color: colorOf(a.kind),
      heat: Math.sqrt(a.reads / maxReads),
      badge: a.notes || undefined,
      title: tr("{id} — {files} archivos, leídos {reads} veces{v4}", { id: a.id, files: n(a.files), reads: n(a.reads), v4: a.notes ? `, ${a.notes} notas` : "" }),
    }));
  }, [g]);

  if (graph.isLoading) return <Loading className="" label={tr("Armando el cerebro del proyecto…")} />;
  if (graph.isError) return <p className="rounded-container border border-line bg-panel px-4 py-6 text-ui text-danger">{(graph.error as Error).message}</p>;
  if (!g?.areas.length)
    return (
      <p className="rounded-container border border-line bg-panel px-4 py-6 text-ui text-ink-muted">
        {tr("Todavía no hay mapa del proyecto. Se arma solo cuando el equipo trabaja (o la primera vez que un agente usa la herramienta «mapa»).")}
      </p>
    );

  return (
    <section
      data-pantalla-completa
      className={cn(
        "overflow-hidden rounded-container border border-line bg-panel [&:is(:fullscreen,[data-expandido])]:[--alto-grafico:calc(100dvh-92px)]",
        PANTALLA_COMPLETA,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-line px-4 py-2.5 text-meta text-ink-muted">
        <span>
          <b className="text-ink">{n(g.files)}</b> {tr("archivos indexados")}
        </span>
        <span>
          <b className="text-ink">{g.areas.length}</b> {tr("áreas")}
        </span>
        <span>
          <b className="text-ink">{n(g.steps)}</b> {tr("pasos que leyeron archivos")}
        </span>
        <span>
          <b className="text-ink">{n(g.memory)}</b> {tr("notas en la memoria")}
        </span>
      </div>
      <BrainGraph nodes={nodes} links={g.links} onSelect={onArea} height={ALTO_GRAFICO} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line px-4 py-2.5 text-meta text-ink-muted">
        {Object.entries(FILE_KIND).map(([k, v]) => (
          <span key={k} className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-full" style={{ background: v.color }} aria-hidden /> {v.label}
          </span>
        ))}
        <span>{tr("· Más brillo: los agentes la leyeron más")}</span>
        <span>{tr("· Unidas: se leyeron en el mismo paso")}</span>
        <span className="flex items-center gap-1.5">
          · <span className="inline-block size-2.5 rounded-full bg-warn" aria-hidden /> {tr("notas de la memoria")}
        </span>
        <span className="ml-auto text-ink-faint">{tr("Tocá un área para verla por dentro · rueda para acercar")}</span>
      </div>
    </section>
  );
}

/** Un área por dentro: el «cerebro chico» con sus archivos indexados, lo que define cada uno y sus notas. */
function AreaSheet({ area, onClose, onOpenFile }: { area: string; onClose: () => void; onOpenFile: (path: string) => void }) {
  const detail = useQuery({
    queryKey: ["cerebro", area],
    queryFn: () => getJson<AreaDetail>(`/api/memory/brain?area=${encodeURIComponent(area)}`),
  });
  const [file, setFile] = useState<string | null>(null);
  const forget = useForget();
  const d = detail.data;
  const nodes = useMemo<BrainNode[]>(() => {
    if (!d) return [];
    const maxReads = Math.max(1, ...d.files.map((f) => f.reads));
    return d.files.map((f) => ({
      id: f.path,
      label: f.name.split("/").pop() ?? f.name,
      size: 1 + f.symbols.length + f.moreSymbols + f.lines / 80,
      color: colorOf(f.kind),
      heat: Math.sqrt(f.reads / maxReads),
      title: tr("{name} — {lines} líneas, leído {reads} veces", { name: f.name, lines: n(f.lines), reads: n(f.reads) }),
    }));
  }, [d]);
  const current = d?.files.find((f) => f.path === file) ?? null;

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto bg-panel data-[side=right]:sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 font-mono text-[15px]">
            <Network size={16} className="text-accent" aria-hidden /> {area}
          </SheetTitle>
          <SheetDescription>
            {d
              ? tr("{total} archivos indexados{v2} · {length} notas de la memoria", { total: n(d.total), v2: d.files.length < d.total ? ` (se ven los ${d.files.length} más usados)` : "", length: d.notes.length })
              : tr("Cargando…")}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-6">
          {detail.isLoading ? <Loading className="" label={tr("Abriendo el área…")} /> : null}
          {detail.isError ? <p className="text-ui text-danger">{(detail.error as Error).message}</p> : null}
          {d ? (
            <div className="overflow-hidden rounded-container border border-line">
              <BrainGraph nodes={nodes} links={d.links} selected={file} onSelect={setFile} height={340} minR={4} maxR={18} aspect={1.7} />
            </div>
          ) : null}
          {current ? (
            <div className="rounded-container border border-line px-3 py-2.5">
              <div className="flex items-start gap-2">
                <p className="min-w-0 flex-1 font-mono text-[12px] break-all text-ink">{current.path}</p>
                <button
                  type="button"
                  onClick={() => onOpenFile(current.path)}
                  className="flex shrink-0 items-center gap-1 rounded-control border border-line px-2 py-0.5 text-meta text-ink hover:border-accent"
                >
                  <FolderTree size={12} aria-hidden /> {tr("Abrir")}
                </button>
              </div>
              <p className="mt-0.5 text-meta text-ink-faint">
                {[current.lang ?? current.kind, tr("{lines} líneas", { lines: n(current.lines) }), tr("leído {reads} veces por los agentes", { reads: n(current.reads) })].join(" · ")}
              </p>
              {current.symbols.length ? (
                <ul className="mt-2 max-h-64 overflow-y-auto text-[12px]">
                  {current.symbols.map((s, i) => (
                    <li key={`${s.name}-${s.line}-${i}`} className="flex items-baseline gap-2 py-0.5">
                      <span className="w-16 shrink-0 text-ink-faint">{s.kind}</span>
                      <span className="min-w-0 flex-1 truncate font-mono text-ink">{s.name}</span>
                      <span className="shrink-0 font-mono text-ink-faint">:{s.line}</span>
                    </li>
                  ))}
                  {current.moreSymbols ? <li className="pt-1 text-ink-faint">{tr("… y")} {current.moreSymbols} {tr("más")}</li> : null}
                </ul>
              ) : (
                <p className="mt-2 text-meta text-ink-muted">{tr("El mapa no encontró definiciones ni títulos en este archivo.")}</p>
              )}
            </div>
          ) : d?.files.length ? (
            <p className="text-meta text-ink-muted">
              {tr("Tocá un archivo para ver qué define y en qué línea: es lo que los agentes consultan con «simbolos» en vez de abrirlo entero.")}
            </p>
          ) : null}
          {d?.notes.length ? (
            <div>
              <h3 className="mb-1.5 text-ui font-medium text-ink">{tr("Lo que el equipo anotó sobre esta área")}</h3>
              <NoteList items={d.notes} onForget={(id) => forget.mutate(id)} />
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function NotesView() {
  const [q, setQ] = useState("");
  const notes = useQuery({
    queryKey: ["memoria", q],
    queryFn: () => getJson<{ items: Note[] }>(`/api/memory?buscar=${encodeURIComponent(q)}`),
    refetchInterval: 15_000,
  });
  const forget = useForget();
  const items = notes.data?.items ?? [];
  return (
    <>
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-faint" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Buscar en la memoria…")} className="pl-8" aria-label={tr("Buscar en la memoria")} />
      </div>
      {notes.isLoading ? <Loading className="" label={tr("Cargando…")} /> : null}
      {notes.data && !items.length ? (
        <p className="rounded-container border border-line bg-panel px-4 py-6 text-ui text-ink-muted">
          {q ? tr("Nada anotado sobre eso.") : tr("Todavía no hay nada anotado. Los agentes anotan con la herramienta «recordar» mientras trabajan.")}
        </p>
      ) : null}
      {items.length ? <NoteList items={items} onForget={(id) => forget.mutate(id)} /> : null}
    </>
  );
}

function NoteList({ items, onForget }: { items: Note[]; onForget: (id: string) => void }) {
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-container border border-line bg-panel">
      {items.map((note) => {
        const k = KIND[note.tipo] ?? KIND.dato;
        return (
          <li key={note.id} className="group flex items-start gap-3 px-4 py-3">
            <span className={cn("mt-0.5 shrink-0 rounded-full border px-2 text-[11px]", k.cls)}>{k.label}</span>
            <div className="min-w-0 flex-1">
              <p className="text-ui break-words text-ink">{note.texto}</p>
              <p className="mt-0.5 text-meta text-ink-faint">
                {[
                  note.rol,
                  formatDistanceToNow(new Date(note.at), {
                    addSuffix: true,
                    locale: dateLocale(),
                  }),
                  note.veces > 1 ? tr("anotado {veces} veces", { veces: note.veces }) : null,
                  note.de ? tr("de {pc}", { pc: note.de }) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onForget(note.id)}
              className="shrink-0 rounded p-1 text-ink-faint opacity-0 transition-opacity group-hover:opacity-100 hover:text-danger focus:opacity-100"
              title={tr("Borrar esta nota")}
              aria-label={tr("Borrar esta nota")}
            >
              <Trash2 size={15} aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
