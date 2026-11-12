"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Crosshair, FileText, Minus, Orbit, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/feedback/Loading";
import { BrainGraph, type BrainNode } from "./BrainGraph";
import { ALTO_GRAFICO, PANTALLA_COMPLETA } from "./ZoomControls";
import { type Galaxy, type GalaxyTarget, type SymbolRef, IN_COLOR, OUT_COLOR, baseName, fmt, getJson, symbolColor } from "./brain-shared";
import { tr } from "@/i18n/text";

const DIRS = [
  ["both", tr("Ambos sentidos")],
  ["in", tr("Quién lo usa")],
  ["out", tr("Qué usa")],
] as const;

/**
 * Galaxia: una definición (función, clase, tabla…) en el centro, quién la usa y qué usa ella, por capas. Tocá otra
 * para centrarte en ella o abrir su archivo.
 */
export function GalaxyView({
  target,
  onTarget,
  onOpenFile,
}: {
  target: GalaxyTarget | null;
  onTarget: (t: GalaxyTarget) => void;
  onOpenFile: (p: string) => void;
}) {
  const [dir, setDir] = useState<"both" | "in" | "out">("both");
  const [layers, setLayers] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const g = useQuery({
    queryKey: ["cerebro", "galaxia", target?.name, target?.path, dir, layers],
    queryFn: () =>
      getJson<Galaxy>(
        `/api/memory/brain?galaxia=${encodeURIComponent(target!.name)}${target!.path ? `&ruta=${encodeURIComponent(target!.path)}` : ""}&dir=${dir}&capas=${layers}`,
      ),
    enabled: !!target,
  });
  const data = g.data;
  const graph = useMemo(() => {
    if (!data) return { nodes: [] as BrainNode[], links: [] };
    const nodes: BrainNode[] = data.nodes.map((n) => ({
      id: n.id,
      label: n.name,
      size: n.layer === 0 ? 4 : 1,
      color: symbolColor(n.kind),
      heat: Math.max(0.15, 1 - n.layer * 0.35),
      ring: n.layer === 0,
      title: tr("{name} — {kind} en {path}{v4}", { name: n.name, kind: n.kind, path: n.path, v4: n.line ? `:${n.line}` : "" }),
    }));
    return {
      nodes,
      links: data.edges.map((e) => ({
        a: e.from,
        b: e.to,
        w: 1,
        color: e.dir === "in" ? IN_COLOR : OUT_COLOR,
      })),
    };
  }, [data]);
  const sel = data?.nodes.find((n) => n.id === selected) ?? null;

  return (
    <section
      data-pantalla-completa
      className={cn(
        "overflow-hidden rounded-container border border-line bg-panel [&:is(:fullscreen,[data-expandido])]:[--alto-grafico:calc(100dvh-48px)]",
        PANTALLA_COMPLETA,
      )}
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
        <SymbolSearch onPick={(s) => (setSelected(null), onTarget({ name: s.name, path: s.path }))} />
        {target ? (
          <span className="flex min-w-0 items-center gap-1 font-mono text-ui text-ink" title={target.path ?? ""}>
            <Orbit size={14} className="shrink-0 text-warn" aria-hidden /> <span className="truncate">{target.name}</span>
          </span>
        ) : null}
        <div className="flex rounded-control border border-line p-0.5">
          {DIRS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setDir(id)}
              className={cn("rounded-[3px] px-2 py-0.5 text-meta", dir === id ? "bg-accent-tint text-accent-text" : "text-ink-muted hover:text-ink")}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 text-meta text-ink-muted">
          <button
            type="button"
            onClick={() => setLayers((n) => Math.max(1, n - 1))}
            disabled={layers <= 1}
            className="rounded-control border border-line p-1 hover:text-ink disabled:opacity-40"
            aria-label={tr("Una capa menos")}
          >
            <Minus size={12} aria-hidden />
          </button>
          <span className="w-14 text-center">
            {layers} {layers === 1 ? tr("capa") : tr("capas")}
          </span>
          <button
            type="button"
            onClick={() => setLayers((n) => Math.min(3, n + 1))}
            disabled={layers >= 3}
            className="rounded-control border border-line p-1 hover:text-ink disabled:opacity-40"
            aria-label={tr("Una capa más")}
          >
            <Plus size={12} aria-hidden />
          </button>
        </div>
        {data ? (
          <span className="ml-auto text-meta text-ink-faint">
            {fmt(data.nodes.length)} {tr("nodos ·")} {fmt(data.edges.length)} {tr("uniones")}
            {data.limited ? " " + tr("· hasta 160: acercate con menos capas o un solo sentido") : ""}
          </span>
        ) : null}
      </div>
      <div className="relative">
        {!target ? <Start onPick={(s) => onTarget({ name: s.name, path: s.path })} /> : null}
        {g.isLoading ? <Loading className="py-24" label={tr("Buscando quién la usa y qué usa…")} /> : null}
        {g.isError ? <p className="p-6 text-ui text-danger">{(g.error as Error).message}</p> : null}
        {data ? (
          <BrainGraph
            nodes={graph.nodes}
            links={graph.links}
            selected={selected}
            onSelect={setSelected}
            height={ALTO_GRAFICO}
            minR={3.5}
            maxR={11}
            labels="focus"
          />
        ) : null}
        {data ? (
          <div className="pointer-events-none absolute bottom-3 left-3 flex gap-3 rounded-control border border-line bg-panel/90 px-2.5 py-1.5 text-meta text-ink-muted">
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4" style={{ background: IN_COLOR }} aria-hidden /> {tr("lo usa")}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4" style={{ background: OUT_COLOR }} aria-hidden /> {tr("usa a")}
            </span>
          </div>
        ) : null}
        {sel ? (
          <div className="absolute right-3 bottom-3 w-72 rounded-container border border-line bg-popover p-3 shadow-float">
            <p className="font-mono text-[10.5px] tracking-[0.18em] text-accent-text uppercase">{sel.kind}</p>
            <p className="mt-0.5 font-mono text-ui break-all text-ink">{sel.name}</p>
            <p className="mt-0.5 text-meta break-all text-ink-faint">
              {sel.path}
              {sel.line ? `:${sel.line}` : ""} {tr("· capa")} {sel.layer}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {sel.kind !== "archivo" ? (
                <button
                  type="button"
                  onClick={() => (setSelected(null), onTarget({ name: sel.name, path: sel.path }))}
                  className="flex items-center gap-1 rounded-control border border-line px-2 py-0.5 text-meta text-ink hover:border-accent"
                >
                  <Crosshair size={12} aria-hidden /> {tr("Centrar acá")}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => onOpenFile(sel.path)}
                className="flex items-center gap-1 rounded-control border border-line px-2 py-0.5 text-meta text-ink hover:border-accent"
              >
                <FileText size={12} aria-hidden /> {tr("Abrir")} {baseName(sel.path)}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function SymbolSearch({ onPick }: { onPick: (s: SymbolRef) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const found = useQuery({
    queryKey: ["cerebro", "simbolos", q],
    queryFn: () => getJson<SymbolRef[]>(`/api/memory/brain?simbolos=${encodeURIComponent(q)}`),
    enabled: q.trim().length >= 2,
  });
  return (
    <div className="relative w-64">
      <Search size={13} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-faint" aria-hidden />
      <Input
        value={q}
        onChange={(e) => (setQ(e.target.value), setOpen(true))}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={tr("Buscar función, clase, tabla…")}
        className="h-7 pl-7 text-meta"
        aria-label={tr("Buscar una definición")}
      />
      {open && found.data?.length ? (
        <ul className="absolute top-8 left-0 z-20 max-h-72 w-96 overflow-y-auto rounded-container border border-line bg-popover py-1 shadow-float">
          {found.data.map((s) => (
            <li key={`${s.path}:${s.line}:${s.name}`}>
              <button type="button" onMouseDown={() => (onPick(s), setQ(""), setOpen(false))} className="w-full px-3 py-1 text-left hover:bg-surface-hover">
                <span className="font-mono text-ui text-ink">{s.name}</span> <span className="text-meta text-ink-faint">{s.kind}</span>
                <span className="block truncate text-[10.5px] text-ink-faint">
                  {s.path}:{s.line}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Start({ onPick }: { onPick: (s: SymbolRef) => void }) {
  const pop = useQuery({
    queryKey: ["cerebro", "populares"],
    queryFn: () => getJson<SymbolRef[]>("/api/memory/brain?vista=populares"),
  });
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <Orbit size={30} className="text-accent" aria-hidden />
      <p className="max-w-md text-ui text-ink-muted">
        {tr("Buscá una definición para ver quién la usa y qué usa ella. Es lo que el equipo consulta con «donde_se_usa» antes de cambiar algo.")}
      </p>
      {pop.data?.length ? (
        <div className="flex max-w-2xl flex-wrap justify-center gap-1.5">
          <span className="w-full text-meta text-ink-faint">{tr("Las más nombradas del proyecto:")}</span>
          {pop.data.map((s) => (
            <button
              key={`${s.path}:${s.name}`}
              type="button"
              onClick={() => onPick(s)}
              className="rounded-full border border-line px-2.5 py-0.5 font-mono text-meta text-ink hover:border-accent"
              title={`${s.path}:${s.line}`}
            >
              {s.name} <span className="text-ink-faint">{s.uses}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
