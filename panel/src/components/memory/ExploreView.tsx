"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, FileText, Folder, Orbit, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/feedback/Loading";
import { BrainGraph, type BrainNode } from "./BrainGraph";
import { PANTALLA_COMPLETA } from "./ZoomControls";
import { type FileDetail, type GalaxyTarget, type MapFile, IN_COLOR, OUT_COLOR, baseName, colorOf, fmt, getJson } from "./brain-shared";
import { tr } from "@/i18n/text";

type Dir = {
  name: string;
  path: string;
  dirs: Map<string, Dir>;
  files: MapFile[];
  count: number;
};

function tree(files: MapFile[]): Dir {
  const root: Dir = {
    name: "",
    path: "",
    dirs: new Map(),
    files: [],
    count: 0,
  };
  for (const f of files) {
    const parts = f.path.split("/");
    let d = root;
    d.count++;
    for (const part of parts.slice(0, -1)) {
      const path = d.path ? `${d.path}/${part}` : part;
      if (!d.dirs.has(part))
        d.dirs.set(part, {
          name: part,
          path,
          dirs: new Map(),
          files: [],
          count: 0,
        });
      d = d.dirs.get(part)!;
      d.count++;
    }
    d.files.push(f);
  }
  compact(root);
  return root;
}

/** Carpetas con una sola carpeta adentro y ningún archivo se muestran juntas («src/main/java/com/…»): en Java son 6 clics. */
function compact(d: Dir) {
  for (const [key, child] of [...d.dirs]) {
    let c = child;
    while (c.dirs.size === 1 && !c.files.length) {
      const only = [...c.dirs.values()][0];
      c = { ...only, name: `${c.name}/${only.name}` };
    }
    compact(c);
    d.dirs.set(key, c);
  }
}

/**
 * Explorar: el árbol de archivos que indexó el mapa; el archivo elegido con lo que define, su contenido y hasta dónde
 * llega un cambio; y al costado su galaxia chica (a quién usa y quién lo usa).
 */
export function ExploreView({
  prefix,
  file,
  onFile,
  onGalaxy,
}: {
  prefix: string;
  file: string | null;
  onFile: (p: string) => void;
  onGalaxy: (t: GalaxyTarget) => void;
}) {
  const files = useQuery({
    queryKey: ["cerebro", "archivos"],
    queryFn: () => getJson<MapFile[]>("/api/memory/brain?vista=archivos"),
  });
  const [filter, setFilter] = useState("");
  // Lo que abrió o cerró la persona; la carpeta del archivo elegido (o del área que llegó de Arquitectura) va abierta
  const [toggled, setToggled] = useState<Set<string>>(() => new Set());
  const open = useMemo(() => {
    const o = new Set(openFor(file ?? prefix ?? ""));
    for (const t of toggled)
      if (o.has(t)) o.delete(t);
      else o.add(t);
    return o;
  }, [toggled, file, prefix]);

  const list = useMemo(() => {
    const all = files.data ?? [];
    const q = filter.trim().toLowerCase();
    return q ? all.filter((f) => f.path.toLowerCase().includes(q)) : all;
  }, [files.data, filter]);
  const root = useMemo(() => tree(list), [list]);

  return (
    <section
      data-pantalla-completa
      className={cn(
        "grid overflow-hidden rounded-container border border-line bg-panel lg:h-[max(600px,calc(100dvh-220px))] lg:grid-cols-[260px_minmax(0,1fr)_320px] [&:is(:fullscreen,[data-expandido])]:h-dvh",
        PANTALLA_COMPLETA,
      )}
    >
      <div className="flex max-h-[420px] min-h-0 flex-col border-b border-line lg:max-h-none lg:border-r lg:border-b-0">
        <div className="relative border-b border-line p-2">
          <Search size={13} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-faint" aria-hidden />
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={tr("Filtrar archivos…")}
            className="h-7 pl-7 text-meta"
            aria-label={tr("Filtrar archivos")}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto py-1 text-meta">
          {files.isLoading ? <Loading className="" label={tr("Leyendo el mapa…")} /> : null}
          <DirView
            dir={root}
            depth={0}
            open={open}
            forceOpen={!!filter.trim()}
            toggle={(p) => setToggled((o) => toggleSet(o, p))}
            selected={file}
            onFile={onFile}
          />
        </div>
      </div>
      {file ? <FilePane path={file} onFile={onFile} onGalaxy={onGalaxy} /> : <Empty />}
    </section>
  );
}

const openFor = (p: string) => {
  const parts = p.split("/").filter(Boolean);
  const out = new Set<string>();
  for (let i = 1; i <= parts.length; i++) out.add(parts.slice(0, i).join("/"));
  return out;
};
const toggleSet = (s: Set<string>, k: string) => {
  const n = new Set(s);
  if (n.has(k)) n.delete(k);
  else n.add(k);
  return n;
};

function DirView({
  dir,
  depth,
  open,
  forceOpen,
  toggle,
  selected,
  onFile,
}: {
  dir: Dir;
  depth: number;
  open: Set<string>;
  forceOpen: boolean;
  toggle: (p: string) => void;
  selected: string | null;
  onFile: (p: string) => void;
}) {
  const dirs = [...dir.dirs.values()].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      {dirs.map((d) => {
        const isOpen = forceOpen || open.has(d.path);
        return (
          <div key={d.path}>
            <button
              type="button"
              onClick={() => toggle(d.path)}
              className="flex w-full items-center gap-1 py-0.5 pr-2 text-left text-ink-muted hover:bg-surface-hover hover:text-ink"
              style={{ paddingLeft: 8 + depth * 12 }}
            >
              {isOpen ? <ChevronDown size={12} aria-hidden /> : <ChevronRight size={12} aria-hidden />}
              <Folder size={12} className="shrink-0 text-ink-faint" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{d.name}</span>
              <span className="text-[10.5px] text-ink-faint">{d.count}</span>
            </button>
            {isOpen ? <DirView dir={d} depth={depth + 1} open={open} forceOpen={forceOpen} toggle={toggle} selected={selected} onFile={onFile} /> : null}
          </div>
        );
      })}
      {dir.files.map((f) => (
        <button
          key={f.path}
          type="button"
          onClick={() => onFile(f.path)}
          className={cn(
            "flex w-full items-center gap-1.5 py-0.5 pr-2 text-left hover:bg-surface-hover",
            selected === f.path ? "bg-accent-tint text-accent-text" : "text-ink",
          )}
          style={{ paddingLeft: 20 + depth * 12 }}
          title={f.path}
        >
          <span className="inline-block size-1.5 shrink-0 rounded-full" style={{ background: colorOf(f.kind) }} aria-hidden />
          <span className="min-w-0 flex-1 truncate font-mono text-[11.5px]">{baseName(f.path)}</span>
          {f.symbols ? <span className="text-[10.5px] text-ink-faint">{f.symbols}</span> : null}
        </button>
      ))}
    </>
  );
}

function Empty() {
  return (
    <div className="col-span-2 flex flex-col items-center justify-center gap-2 p-10 text-center text-ui text-ink-muted">
      <FileText size={28} className="text-ink-faint" aria-hidden />
      {tr("Elegí un archivo para ver qué define, quién lo usa y hasta dónde llega un cambio.")}
    </div>
  );
}

function FilePane({ path, onFile, onGalaxy }: { path: string; onFile: (p: string) => void; onGalaxy: (t: GalaxyTarget) => void }) {
  const q = useQuery({
    queryKey: ["cerebro", "archivo", path],
    queryFn: () => getJson<FileDetail>(`/api/memory/brain?archivo=${encodeURIComponent(path)}`),
  });
  const [line, setLine] = useState<number | null>(null);
  const codeRef = useRef<HTMLDivElement>(null);
  const d = q.data;
  useEffect(() => {
    if (!line) return;
    codeRef.current?.querySelector(`[data-line="${line}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [line]);

  const graph = useMemo(() => {
    if (!d) return { nodes: [] as BrainNode[], links: [] };
    const nodes = new Map<string, BrainNode>();
    nodes.set(d.path, {
      id: d.path,
      label: baseName(d.path),
      size: 3,
      color: colorOf(d.kind),
      heat: 1,
      ring: true,
      title: d.path,
    });
    const add = (p: string, kind: string) => {
      if (!nodes.has(p))
        nodes.set(p, {
          id: p,
          label: baseName(p),
          size: 1,
          color: colorOf(kind),
          heat: 0.35,
          title: p,
        });
    };
    const links = [
      ...d.uses.map((u) => (add(u.path, u.kind), { a: d.path, b: u.path, w: u.count, color: OUT_COLOR })),
      ...d.usedBy.map((u) => (add(u.path, u.kind), { a: u.path, b: d.path, w: u.count, color: IN_COLOR })),
    ];
    return { nodes: [...nodes.values()], links };
  }, [d]);

  const crumbs = path.split("/");
  const lines = useMemo(() => (d?.content ?? "").split(/\r?\n/), [d]);
  return (
    <>
      <div className="flex min-h-0 min-w-0 flex-col border-b border-line lg:border-r lg:border-b-0">
        <div className="border-b border-line px-4 py-2.5">
          <p className="truncate font-mono text-[12px] text-ink-muted" title={path}>
            {crumbs.slice(0, -1).join(" › ")}
            {crumbs.length > 1 ? " › " : ""}
            <span className="text-accent-text">{crumbs.at(-1)}</span>
          </p>
          {d ? (
            <>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-meta text-ink-muted">
                <span>
                  {tr("Lo usan")} <b className="text-ink">{fmt(d.impact.direct)}</b> {tr("archivos")}
                </span>
                <span>
                  {tr("Un cambio alcanza a")} <b className="text-ink">{fmt(d.impact.reached)}</b>
                </span>
                <span>
                  <b className="text-ink">{fmt(d.impact.tests)}</b> {tr("pruebas en el camino")}
                </span>
                <span className="text-ink-faint">{[d.lang ?? d.kind, tr("{lines} líneas", { lines: fmt(d.lines) })].join(" · ")}</span>
              </div>
              {d.symbols.length ? (
                <div className="mt-2 flex max-h-16 flex-wrap gap-1 overflow-y-auto">
                  {d.symbols.slice(0, 60).map((s, i) => (
                    <span key={`${s.name}-${s.line}-${i}`} className="flex items-center overflow-hidden rounded-control border border-line text-[11px]">
                      <button
                        type="button"
                        onClick={() => setLine(s.line)}
                        className="px-1.5 py-0.5 font-mono text-ink hover:bg-surface-hover"
                        title={tr("{kind}, línea {line}", { kind: s.kind, line: s.line })}
                      >
                        {s.name}
                        <span className="text-ink-faint">:{s.line}</span>
                      </button>
                      {/^(título|sección|clave)/.test(s.kind) ? null : (
                        <button
                          type="button"
                          onClick={() => onGalaxy({ name: s.name, path })}
                          className="border-l border-line px-1 py-0.5 text-ink-faint hover:bg-surface-hover hover:text-accent-text"
                          title={tr("Ver en la galaxia: quién lo usa y qué usa")}
                          aria-label={tr("Ver {name} en la galaxia", { name: s.name })}
                        >
                          <Orbit size={11} aria-hidden />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
        <div ref={codeRef} className="min-h-0 flex-1 overflow-auto bg-canvas/40 py-1 font-mono text-[12px] leading-[19px] max-lg:max-h-[520px]">
          {q.isLoading ? <Loading className="" label={tr("Abriendo el archivo…")} /> : null}
          {q.isError ? <p className="p-4 text-ui text-danger">{(q.error as Error).message}</p> : null}
          {d
            ? lines.map((text, i) => (
                <div key={i} data-line={i + 1} className={cn("flex", line === i + 1 && "bg-accent-tint")}>
                  <span className="w-12 shrink-0 pr-3 text-right text-ink-faint select-none">{i + 1}</span>
                  <span className="pr-4 whitespace-pre text-ink">{text || " "}</span>
                </div>
              ))
            : null}
          {d?.truncated ? <p className="px-4 py-2 text-meta text-ink-faint">{tr("… el archivo sigue (se muestra el primer medio mega).")}</p> : null}
        </div>
      </div>
      <div className="flex min-h-0 flex-col">
        <div className="flex items-center justify-between border-b border-line px-3 py-2 text-meta">
          <span className="font-medium text-ink">{tr("Sus relaciones")}</span>
          <span className="text-ink-faint">{d ? tr("{length} archivos · {length2} uniones", { length: graph.nodes.length, length2: graph.links.length }) : ""}</span>
        </div>
        {d && graph.links.length ? (
          <BrainGraph
            nodes={graph.nodes}
            links={graph.links}
            selected={path}
            onSelect={(id) => id !== path && onFile(id)}
            height={300}
            minR={5}
            maxR={12}
            labels="all"
            aspect={1}
          />
        ) : d ? (
          <p className="p-4 text-meta text-ink-muted">{tr("Ningún otro archivo lo nombra, y él no nombra a otros.")}</p>
        ) : null}
        {d ? (
          <div className="min-h-0 flex-1 overflow-y-auto border-t border-line px-3 py-2 text-meta">
            <RelList title={tr("Usa a")} color={OUT_COLOR} items={d.uses} onFile={onFile} />
            <RelList title={tr("Lo usan")} color={IN_COLOR} items={d.usedBy} onFile={onFile} />
          </div>
        ) : null}
      </div>
    </>
  );
}

function RelList({ title, color, items, onFile }: { title: string; color: string; items: FileDetail["uses"]; onFile: (p: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="mb-2">
      <h4 className="mb-0.5 flex items-center gap-1.5 font-medium text-ink">
        <span className="inline-block h-0.5 w-3" style={{ background: color }} aria-hidden /> {title}{" "}
        <span className="font-normal text-ink-faint">{items.length}</span>
      </h4>
      <ul>
        {items.map((it) => (
          <li key={it.path}>
            <button type="button" onClick={() => onFile(it.path)} className="w-full rounded px-1 py-0.5 text-left hover:bg-surface-hover" title={it.path}>
              <span className="block truncate font-mono text-ink">{baseName(it.path)}</span>
              <span className="block truncate text-[10.5px] text-ink-faint">{it.names.join(", ")}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
