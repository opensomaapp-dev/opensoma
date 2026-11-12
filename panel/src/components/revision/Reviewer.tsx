"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  FileDiff,
  Folder,
  Loader2,
  MessageSquarePlus,
  MessageSquareShare,
  Pencil,
  Search,
  PanelRightClose,
  PanelRightOpen,
  Send,
  SquareTerminal,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Markdown } from "@/components/ui/markdown";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  type CommentStatus,
  type DiffRow,
  type RevisionComment,
  type RevisionFileDetail,
  type RevisionFileSummary,
  addRevisionComment,
  deleteRevisionComment,
  getRevision,
  getRevisionFile,
  getTaskDiff,
  openRevisionFile,
  rawUrl,
  resolveRevisionComment,
  saveRevisionEdit,
  sendRevision,
  setFileReviewed,
  updateRevisionComment,
} from "@/lib/api/revision";
import { cn } from "@/lib/utils";
import { EmailViewer } from "./EmailViewer";
import { OfficeViewer } from "./OfficeViewer";
import { FileIcon } from "./FileIcon";
import { TerminalPanel } from "./TerminalPanel";
import { ExplorerTree } from "./ExplorerTree";
import { ChatPanel } from "./ChatPanel";
import { type HlToken, useHighlight } from "./highlight";
import { Loading } from "@/components/feedback/Loading";
import { tr } from "@/i18n/text";

/**
 * Revisor de la entrega: los archivos que cambió la corrida, cada uno en una vista que se entiende (el documento
 * formateado, no un diff), comentarios sobre párrafos o líneas que se juntan como borrador, edición directa y
 * "Enviar al equipo": una tarea por archivo para el rol que lo hizo.
 */
export function Reviewer({ runId }: { runId: string }) {
  const qc = useQueryClient();
  const router = useRouter();
  const search = useSearchParams();
  const selected = search.get("archivo");
  const q = useQuery({ queryKey: ["revision", runId], queryFn: () => getRevision(runId), refetchInterval: 6000 });
  const files = useMemo(() => q.data?.files ?? [], [q.data]);
  const revision = q.data?.revision;
  // Pestañas de archivos abiertos (como en un editor): se recuerdan por corrida mientras dure la sesión
  const tabsKey = `opensoma.revisor.${runId}.pestanas`;
  const [openTabs, setOpenTabs] = useState<string[]>(() => {
    try {
      const t = JSON.parse(sessionStorage.getItem(tabsKey) ?? "[]");
      return Array.isArray(t) ? t.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  });
  const [emptied, setEmptied] = useState(false);
  const valid = openTabs;
  const current = selected || (valid[0] ?? (emptied ? null : (files[0]?.path ?? null)));
  const tabs = current && !valid.includes(current) ? [...valid, current] : valid;
  const saveTabs = (next: string[]) => {
    setOpenTabs(next);
    try {
      sessionStorage.setItem(tabsKey, JSON.stringify(next));
    } catch {
      /* queda en memoria */
    }
  };
  const go = (path: string | null) => {
    const url = new URL(window.location.href);
    if (path) url.searchParams.set("archivo", path);
    else url.searchParams.delete("archivo");
    router.replace(`${url.pathname}?${url.searchParams.toString()}`, { scroll: false });
  };
  const select = (path: string) => {
    setEmptied(false);
    if (!tabs.includes(path)) saveTabs([...tabs, path]);
    else if (tabs !== openTabs) saveTabs(tabs);
    go(path);
  };
  const closeTab = (path: string) => {
    const i = tabs.indexOf(path);
    const rest = tabs.filter((t) => t !== path);
    saveTabs(rest);
    if (path === current) {
      const next = rest[i] ?? rest[i - 1] ?? null;
      if (!next) setEmptied(true);
      go(next);
    }
  };

  // Panel de terminales (Ctrl+` lo muestra u oculta, como en VS Code)
  const [term, setTerm] = useState(() => {
    try {
      return localStorage.getItem("opensoma.revisor.terminal") === "1";
    } catch {
      return false;
    }
  });
  const [termHeight, setTermHeight] = useState(280);
  // Paneles laterales: se agrandan arrastrando el borde (como en un editor) y se recuerdan
  const [leftW, setLeftW] = useState(() => storedWidth("izquierda", 280));
  const [rightW, setRightW] = useState(() => storedWidth("derecha", 360));
  useEffect(() => {
    try {
      localStorage.setItem("opensoma.revisor.anchos", JSON.stringify({ izquierda: leftW, derecha: rightW }));
    } catch {
      /* sin almacenamiento */
    }
  }, [leftW, rightW]);
  const wide = useWide();
  // Panel derecho: comentarios o chat con un agente (la terminal le pasa lo que tenga al chat)
  // Qué muestra el panel derecho: lo que eligió la persona o, si no eligió, Comentarios si hay y si no Chat
  const [rightChoice, setRight] = useState<"comentarios" | "chat" | null>(null);
  const openComments = revision?.comments.filter((c) => c.status !== "resuelto").length ?? 0;
  const right = rightChoice ?? (openComments ? "comentarios" : "chat");
  // El panel derecho se puede ocultar (como la barra lateral secundaria de VS Code) y se recuerda
  const [showRight, setShowRightState] = useState(() => {
    try {
      return localStorage.getItem("opensoma.revisor.panel-derecho") !== "0";
    } catch {
      return true;
    }
  });
  const setShowRight = (v: boolean) => {
    setShowRightState(v);
    try {
      localStorage.setItem("opensoma.revisor.panel-derecho", v ? "1" : "0");
    } catch {
      /* sin almacenamiento */
    }
  };
  const rightOn = wide && showRight;
  const [chatText, setChatText] = useState("");
  const [chatFocus, setChatFocus] = useState(0);
  const toChat = (t: string) => {
    setChatText((prev) => (prev.trim() ? `${prev}\n\n${t}` : t));
    setRight("chat");
    setShowRight(true);
    setChatFocus((n) => n + 1);
  };
  const toggleTerm = (v?: boolean) =>
    setTerm((t) => {
      const next = v ?? !t;
      try {
        localStorage.setItem("opensoma.revisor.terminal", next ? "1" : "0");
      } catch {
        /* sin almacenamiento */
      }
      return next;
    });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && (e.key === "`" || e.code === "Backquote")) {
        e.preventDefault();
        toggleTerm();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const refresh = () => qc.invalidateQueries({ queryKey: ["revision", runId] });
  const drafts = revision?.comments.filter((c) => c.status === "borrador") ?? [];
  const reviewedCount = files.filter((f) => revision?.reviewed[f.path]).length;

  const send = useMutation({
    mutationFn: () => sendRevision(runId),
    onSuccess: (r) => {
      toast.success(
        tr("Se crearon {length} tarea(s) para el equipo ({v2}).", { length: r.tasks.length, v2: r.tasks.map((t) => `${t.taskId} → ${t.role}`).join(", ") }) + " " +
          (r.alive ? tr("El equipo las toma antes de terminar.") : r.otherWorking ? tr("Otra sesión está trabajando en el proyecto: se hacen cuando retomes esta (una sesión a la vez).") : r.waiting ? tr("Se hacen cuando apruebes.") : r.resumed ? tr("La sesión se retomó.") : ""),
      );
      refresh();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  return (
    <div className="flex h-full flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-2.5">
        <Link href={`/sessions/${encodeURIComponent(runId)}?vista=cambios`} className="inline-flex items-center gap-1 text-ui text-ink-muted hover:text-ink">
          <ArrowLeft size={14} aria-hidden /> {tr("Sesión")}
        </Link>
        <h1 className="text-[16px] font-semibold text-ink">{tr("Revisor")}</h1>
        <span className="font-mono text-meta text-ink-faint">{runId}</span>
        <span className="text-meta text-ink-muted">
          {files.length} {tr("archivo(s) ·")} {reviewedCount} {tr("revisado(s) ·")} {drafts.length} {tr("comentario(s) sin enviar")}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <Button variant={term ? "secondary" : "ghost"} size="sm" onClick={() => toggleTerm()} title={tr("Terminales del proyecto (Ctrl+`)")}>
            <SquareTerminal aria-hidden /> {tr("Terminal")}
          </Button>
          {wide ? (
            <Button
              variant={showRight ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setShowRight(!showRight)}
              title={showRight ? tr("Ocultar el panel de comentarios y chat") : tr("Mostrar el panel de comentarios y chat")}
              aria-pressed={showRight}
            >
              {showRight ? <PanelRightClose aria-hidden /> : <PanelRightOpen aria-hidden />} {tr("Panel")}
              {!showRight && openComments ? <span className="rounded-full bg-accent px-1.5 text-[10px] font-semibold text-white">{openComments}</span> : null}
            </Button>
          ) : null}
          <span className="hidden text-meta text-ink-faint 2xl:inline">{tr("Una tarea por archivo, para el rol que lo hizo")}</span>
          <Button onClick={() => send.mutate()} disabled={!drafts.length || send.isPending}>
            {send.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} {tr("Enviar al equipo")}{drafts.length ? ` (${drafts.length})` : ""}
          </Button>
        </div>
      </header>

      {q.isLoading ? <Loading className="p-4" label={tr("Cargando la entrega…")} /> : null}
      {q.error ? <p className="p-4 text-ui text-danger">{q.error instanceof Error ? q.error.message : String(q.error)}</p> : null}

      {q.data && revision ? (
        <div className="grid min-h-0 flex-1" style={{ gridTemplateColumns: rightOn ? `${leftW}px 4px minmax(0,1fr) 4px ${rightW}px` : `${leftW}px 4px minmax(0,1fr)` }}>
          <LeftPanel runId={runId} files={files} current={current} onSelect={select} comments={revision.comments} reviewed={revision.reviewed} />
          <Splitter label={tr("Ancho del explorador")} onDrag={(dx) => setLeftW((w) => clamp(w + dx, 180, 640))} />
          <div className="flex min-h-0 min-w-0 flex-col">
            <FileTabs tabs={tabs} current={current} files={files} comments={revision.comments} onSelect={select} onClose={closeTab} />
            <div className="flex min-h-0 flex-1 flex-col">
              {!current ? <p className="m-auto text-ui text-ink-faint">{tr("Abrí un archivo del árbol de la izquierda.")}</p> : null}
              {/* Las pestañas abiertas quedan vivas (no se pierde lo que se estaba editando al cambiar de archivo) */}
              {tabs.map((path) => (
                <div key={path} className={cn("min-h-0 flex-1 flex-col", path === current ? "flex" : "hidden")}>
                  <FileView
                    runId={runId}
                    path={path}
                    summary={files.find((f) => f.path === path)}
                    comments={revision.comments.filter((c) => c.file === path)}
                    reviewed={Boolean(revision.reviewed[path])}
                    onChange={refresh}
                    onSendToChat={toChat}
                  />
                </div>
              ))}
            </div>
            {term ? (
              <TerminalPanel
                runId={runId}
                height={termHeight}
                onResize={setTermHeight}
                onHide={() => toggleTerm(false)}
                onSendToChat={toChat}
              />
            ) : null}
          </div>
          {rightOn ? <Splitter label={tr("Ancho del panel de comentarios y chat")} onDrag={(dx) => setRightW((w) => clamp(w - dx, 260, 820))} /> : null}
          <aside aria-label={tr("Comentarios y chat")} className={cn("min-h-0 flex-col bg-panel", rightOn ? "flex" : "hidden")}>
            <div className="flex border-b border-line text-meta" role="tablist" aria-label={tr("Panel derecho")}>
              {(
                [
                  ["comentarios", openComments ? tr("Comentarios ({openComments})", { openComments }) : tr("Comentarios")],
                  ["chat", tr("Chat con un agente")],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={right === v}
                  onClick={() => setRight(v)}
                  className={cn("flex-1 border-b-2 py-1.5", right === v ? "border-accent font-medium text-ink" : "border-transparent text-ink-muted hover:text-ink")}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className={cn("min-h-0 flex-1 flex-col", right === "comentarios" ? "flex" : "hidden")}>
              <CommentsPanel runId={runId} comments={revision.comments} current={current} onSelect={select} onChange={refresh} />
            </div>
            <div className={cn("min-h-0 flex-1 flex-col", right === "chat" ? "flex" : "hidden")}>
              <ChatPanel runId={runId} text={chatText} setText={setChatText} focusKey={chatFocus} />
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function storedWidth(side: "izquierda" | "derecha", fallback: number) {
  try {
    const v = Number(JSON.parse(localStorage.getItem("opensoma.revisor.anchos") ?? "{}")[side]);
    return Number.isFinite(v) && v > 0 ? v : fallback;
  } catch {
    return fallback;
  }
}

/** Pantalla ancha (desde 1280 px): se muestra el panel derecho. */
function useWide() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(min-width: 1280px)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(min-width: 1280px)").matches,
    () => true,
  );
}

/** Borde que se arrastra para cambiar el ancho de un panel. */
function Splitter({ label, onDrag }: { label: string; onDrag: (dx: number) => void }) {
  const start = (e: React.PointerEvent) => {
    e.preventDefault();
    let last = e.clientX;
    const move = (ev: PointerEvent) => {
      onDrag(ev.clientX - last);
      last = ev.clientX;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      title={tr("Arrastrá para cambiar el ancho")}
      onPointerDown={start}
      className="group relative cursor-col-resize bg-line transition-colors hover:bg-accent/60 active:bg-accent"
    >
      <span className="absolute inset-y-0 -left-1 -right-1" aria-hidden />
    </div>
  );
}

/** Pestañas de los archivos abiertos: el activo resaltado; × o clic del medio la cierra. */
function FileTabs({
  tabs,
  current,
  files,
  comments,
  onSelect,
  onClose,
}: {
  tabs: string[];
  current: string | null;
  files: RevisionFileSummary[];
  comments: RevisionComment[];
  onSelect: (p: string) => void;
  onClose: (p: string) => void;
}) {
  if (!tabs.length) return null;
  return (
    <div role="tablist" aria-label={tr("Archivos abiertos")} className="flex shrink-0 overflow-x-auto border-b border-line bg-surface-sunk">
      {tabs.map((path) => {
        const f = files.find((x) => x.path === path);
        const drafts = comments.filter((c) => c.file === path && c.status === "borrador").length;
        const active = path === current;
        return (
          <div
            key={path}
            role="tab"
            aria-selected={active}
            title={path}
            onAuxClick={(e) => e.button === 1 && onClose(path)}
            className={cn(
              "group flex shrink-0 items-center gap-1.5 border-r border-line pl-3 pr-1 text-meta",
              active ? "border-t-2 border-t-accent bg-surface text-ink" : "border-t-2 border-t-transparent text-ink-muted hover:bg-surface-hover hover:text-ink",
            )}
          >
            <button type="button" onClick={() => onSelect(path)} className="flex items-center gap-1.5 py-1.5">
              <FileIcon name={path} size={14} />
              <span className={cn("max-w-[220px] truncate", f?.status === "borrado" && "line-through")}>{path.split("/").pop()}</span>
              {drafts ? <span className="size-1.5 rounded-full bg-accent" aria-label={tr("{drafts} comentario(s) sin enviar", { drafts })} /> : null}
            </button>
            <button
              type="button"
              onClick={() => onClose(path)}
              className={cn("rounded p-0.5 hover:bg-surface-hover", active ? "opacity-80" : "opacity-0 group-hover:opacity-80")}
              aria-label={tr("Cerrar {v1}", { v1: path.split("/").pop() })}
            >
              <X size={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

// ─── Árbol de archivos ──────────────────────────────────────────────────────

const STATUS_MARK: Record<string, { label: string; cls: string; title: string }> = {
  nuevo: { label: "N", cls: "bg-ok-tint text-ok", title: tr("Archivo nuevo") },
  cambiado: { label: "M", cls: "bg-warn-tint text-warn", title: tr("Archivo cambiado") },
  borrado: { label: "B", cls: "bg-danger-tint text-danger", title: tr("Archivo borrado") },
  igual: { label: "", cls: "bg-neutral-tint text-ink-muted", title: tr("Sin cambios en esta sesión") },
};

/** Panel izquierdo: el explorador del proyecto (como un editor) o solo lo que cambió la corrida. */
function LeftPanel({
  runId,
  files,
  current,
  onSelect,
  comments,
  reviewed,
}: {
  runId: string;
  files: RevisionFileSummary[];
  current: string | null;
  onSelect: (p: string) => void;
  comments: RevisionComment[];
  reviewed: Record<string, string>;
}) {
  const [view, setViewState] = useState<"archivos" | "cambios">(() => {
    try {
      return localStorage.getItem("opensoma.revisor.vista") === "cambios" ? "cambios" : "archivos";
    } catch {
      return "archivos";
    }
  });
  const setView = (v: "archivos" | "cambios") => {
    setViewState(v);
    try {
      localStorage.setItem("opensoma.revisor.vista", v);
    } catch {
      /* sin almacenamiento */
    }
  };
  const changed = useMemo(() => new Map(files.map((f) => [f.path, f.status])), [files]);
  return (
    <div className="flex min-h-0 flex-col bg-panel">
      <div className="flex border-b border-line text-meta" role="tablist" aria-label={tr("Qué mostrar")}>
        {(
          [
            ["archivos", tr("Archivos")],
            ["cambios", tr("Cambios ({length})", { length: files.length })],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => setView(v)}
            className={cn("flex-1 border-b-2 py-1.5", view === v ? "border-accent font-medium text-ink" : "border-transparent text-ink-muted hover:text-ink")}
          >
            {label}
          </button>
        ))}
      </div>
      {view === "archivos" ? (
        <ExplorerTree runId={runId} current={current} changed={changed} onSelect={onSelect} />
      ) : files.length ? (
        <FileTree files={files} current={current} onSelect={onSelect} comments={comments} reviewed={reviewed} />
      ) : (
        <p className="p-3 text-meta text-ink-faint">{tr("Esta sesión todavía no cambió ningún archivo.")}</p>
      )}
    </div>
  );
}

function FileTree({
  files,
  current,
  onSelect,
  comments,
  reviewed,
}: {
  files: RevisionFileSummary[];
  current: string | null;
  onSelect: (p: string) => void;
  comments: RevisionComment[];
  reviewed: Record<string, string>;
}) {
  const [filter, setFilter] = useState("");
  const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
  // Carpetas "de apoyo" (solo código o texto, ej. los scripts que usó el equipo) cuando hay otras con documentos:
  // van al final y empiezan cerradas, para que lo que se entrega quede a la vista
  const isDoc = (f: RevisionFileSummary) => ["office", "image", "email"].includes(f.kind);
  const docs = (list: RevisionFileSummary[]) => list.some(isDoc);
  const support = (dir: string, all: RevisionFileSummary[]) => {
    const list = all.filter((f) => dirOf(f.path) === dir);
    return files.some(isDoc) && !docs(list);
  };
  const [closed, setClosed] = useState<Set<string>>(() => new Set([...new Set(files.map((f) => dirOf(f.path)))].filter((d) => d && support(d, files))));
  const shown = files.filter((f) => f.path.toLowerCase().includes(filter.toLowerCase()));
  const byDir = new Map<string, RevisionFileSummary[]>();
  for (const f of shown) byDir.set(dirOf(f.path), [...(byDir.get(dirOf(f.path)) ?? []), f]);
  const groups = new Map([...byDir.entries()].sort(([a], [b]) => Number(support(a, files)) - Number(support(b, files))));
  const count = (p: string) => comments.filter((c) => c.file === p && c.status !== "resuelto").length;

  return (
    <nav aria-label={tr("Archivos de la entrega")} className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-line p-2">
        <label className="flex items-center gap-1.5 rounded border border-line bg-surface-sunk px-2">
          <Search size={13} className="text-ink-faint" aria-hidden />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={tr("Buscar archivo")} className="h-7 w-full bg-transparent text-meta text-ink outline-none" />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {[...groups.entries()].map(([dir, list]) => (
          <div key={dir || "."}>
            {dir ? (
              <button
                type="button"
                onClick={() => setClosed((s) => (s.has(dir) ? new Set([...s].filter((x) => x !== dir)) : new Set([...s, dir])))}
                className="flex w-full items-center gap-1 px-2 py-1 text-left text-meta text-ink-muted hover:text-ink"
                title={dir}
              >
                {closed.has(dir) ? <ChevronRight size={12} aria-hidden /> : <ChevronDown size={12} aria-hidden />}
                <Folder size={12} aria-hidden />
                <span className="truncate">{dir}</span>
              </button>
            ) : null}
            {closed.has(dir)
              ? null
              : list.map((f) => {
                  const st = STATUS_MARK[f.status];
                  const n = count(f.path);
                  return (
                    <button
                      key={f.path}
                      type="button"
                      onClick={() => onSelect(f.path)}
                      title={f.path}
                      className={cn(
                        "flex w-full items-center gap-1.5 py-1 pr-2 text-left text-meta",
                        dir ? "pl-6" : "pl-2",
                        current === f.path ? "bg-accent-tint text-ink" : "text-ink-muted hover:bg-surface-hover hover:text-ink",
                      )}
                    >
                      <FileIcon name={f.path} size={15} />
                      <span className={cn("min-w-0 flex-1 truncate", f.status === "borrado" && "line-through")}>{f.path.split("/").pop()}</span>
                      {n ? <span className="rounded-full bg-accent px-1.5 text-[10px] font-semibold text-white">{n}</span> : null}
                      {reviewed[f.path] ? <Check size={12} className="shrink-0 text-ok" aria-label={tr("revisado")} /> : null}
                      <span className={cn("w-3 shrink-0 text-center text-[10px] font-semibold", st.cls.replace(/bg-\S+/, ""))} title={st.title}>
                        {st.label}
                      </span>
                    </button>
                  );
                })}
          </div>
        ))}
      </div>
    </nav>
  );
}

// ─── Un archivo ─────────────────────────────────────────────────────────────

type Mode = "legible" | "cambios" | "editar";

function FileView({
  runId,
  path,
  summary: summaryIn,
  comments,
  reviewed,
  onChange,
  onSendToChat,
}: {
  runId: string;
  path: string;
  summary?: RevisionFileSummary;
  comments: RevisionComment[];
  reviewed: boolean;
  onChange: () => void;
  /** Pasar un pedazo del archivo (las líneas seleccionadas) al chat con un agente */
  onSendToChat?: (text: string) => void;
}) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["revision-file", runId, path], queryFn: () => getRevisionFile(runId, path) });
  const [mode, setMode] = useState<Mode>("legible");
  // Comentario que se está escribiendo: en una línea, o sobre varias seleccionadas (anchor "líneas a–b"; la caja va al final)
  const [composer, setComposer] = useState<{ line: number | null; excerpt: string | null; anchor?: string | null; at?: number | null } | null>(null);
  // Líneas seleccionadas con el mouse: barra flotante para pedir un cambio o mandarlas al chat
  const [sel, setSel] = useState<{ from: number; to: number; text: string; x: number; y: number } | null>(null);
  const onSelect = (e: React.MouseEvent) => {
    const s = window.getSelection();
    const text = s?.toString() ?? "";
    if (!s || s.isCollapsed || !text.trim()) return setSel(null);
    const lineOf = (node: Node | null) => {
      const el = (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>("[data-line],[data-line-start]");
      if (!el) return null;
      return el.dataset.line ? { from: Number(el.dataset.line), to: Number(el.dataset.line) } : { from: Number(el.dataset.lineStart), to: Number(el.dataset.lineEnd) };
    };
    const a = lineOf(s.anchorNode);
    const b = lineOf(s.focusNode);
    if (!a && !b) return setSel(null);
    const from = Math.min(a?.from ?? b!.from, b?.from ?? a!.from);
    const to = Math.max(a?.to ?? b!.to, b?.to ?? a!.to);
    // El texto, de las líneas del archivo tal cual (lo que copia el navegador trae saltos de más); en Cambios, lo seleccionado
    const exact = mode !== "cambios" && f?.after ? f.after.replace(/\r\n/g, "\n").split("\n").slice(from - 1, to).join("\n") : null;
    // Al lado de donde se soltó el mouse (el final de la selección); si no entra abajo, arriba; siempre en pantalla
    const W = 340;
    const H = 44;
    const x = Math.max(8, Math.min(e.clientX + 12, window.innerWidth - W - 8));
    const y = e.clientY + 16 + H > window.innerHeight - 8 ? Math.max(8, e.clientY - H - 12) : e.clientY + 16;
    setSel({ from, to, text: (exact ?? text).replace(/\s+$/, ""), x, y });
  };
  const askLines = () => {
    if (!sel) return;
    setComposer({ line: sel.from, excerpt: sel.text.slice(0, 2000), anchor: sel.from === sel.to ? null : tr("líneas {from}–{to}", { from: sel.from, to: sel.to }), at: sel.to });
    setSel(null);
    window.getSelection()?.removeAllRanges();
  };
  const linesToChat = () => {
    if (!sel || !onSendToChat) return;
    const where = sel.from === sel.to ? tr("línea {from}", { from: sel.from }) : tr("líneas {from}–{to}", { from: sel.from, to: sel.to });
    onSendToChat(`${tr("En `{path}` ({where}):", { path, where })}\n\n\`\`\`\n${sel.text}\n\`\`\`\n\n`);
    setSel(null);
    window.getSelection()?.removeAllRanges();
  };
  const f = q.data;
  const summary: RevisionFileSummary = summaryIn ?? { path, status: f?.status ?? "igual", added: 0, removed: 0, kind: f?.kind ?? "text" };

  const toggleReviewed = useMutation({
    mutationFn: () => setFileReviewed(runId, path, !reviewed),
    onSuccess: onChange,
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });
  const open = useMutation({
    mutationFn: () => openRevisionFile(runId, path),
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });
  const reloadFile = () => qc.invalidateQueries({ queryKey: ["revision-file", runId, path] });

  const commentBox = (line: number | null, excerpt: string | null) =>
    composer && (composer.at ?? composer.line) === line ? (
      <CommentComposer
        runId={runId}
        file={path}
        line={composer.line}
        excerpt={composer.anchor ? composer.excerpt : excerpt}
        anchor={composer.anchor ?? null}
        onDone={() => {
          setComposer(null);
          onChange();
        }}
      />
    ) : null;
  const ask = (line: number | null, excerpt: string | null) => setComposer({ line, excerpt });
  // En el texto y el código: comentarios de una línea o de varias ("líneas a–b"), donde empiezan
  const inline = (from: number, to: number) => comments.filter((c) => (!c.anchor || c.anchor.startsWith("líneas ")) && c.line !== null && c.line >= from && c.line <= to);

  return (
    <section aria-label={path} className="flex min-h-0 flex-col bg-surface-sunk">
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-4 py-2">
        <FileIcon name={path} size={16} />
        <span className="min-w-0 truncate font-mono text-meta text-ink" title={path}>
          {path}
        </span>
        <span className={cn("rounded px-1.5 text-[11px]", STATUS_MARK[summary.status]?.cls)}>{summary.status === "igual" ? tr("sin cambios") : summary.status}</span>
        {(summary.added || summary.removed) && !["office", "image", "binary"].includes(summary.kind) ? (
          <span className="text-[11px] tabular-nums text-ink-faint">
            <span className="text-ok">+{summary.added}</span> <span className="text-danger">−{summary.removed}</span>
          </span>
        ) : null}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded border border-line p-0.5" role="group" aria-label={tr("Cómo ver el archivo")}>
            {(
              [
                ["legible", tr("Legible"), <Eye key="l" size={13} aria-hidden />],
                ["cambios", tr("Cambios"), <FileDiff key="c" size={13} aria-hidden />],
                ...(f?.editable ? [["editar", tr("Editar"), <Pencil key="e" size={13} aria-hidden />]] : []),
              ] as [Mode, string, React.ReactNode][]
            ).map(([m, label, icon]) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                aria-pressed={mode === m}
                disabled={m === "cambios" && !f?.rows}
                className={cn("inline-flex h-6 items-center gap-1 rounded px-2 text-meta disabled:opacity-40", mode === m ? "bg-surface-hover font-medium text-ink" : "text-ink-muted hover:text-ink")}
              >
                {icon} {label}
              </button>
            ))}
          </div>
          {summary.status !== "borrado" ? (
            <Button variant="ghost" size="sm" onClick={() => open.mutate()} title={tr("Abrir con la aplicación de esta PC")}>
              <ExternalLink aria-hidden /> {tr("Abrir")}
            </Button>
          ) : null}
          <Button variant={reviewed ? "secondary" : "ghost"} size="sm" onClick={() => toggleReviewed.mutate()} disabled={toggleReviewed.isPending}>
            {reviewed ? <CheckCircle2 className="text-ok" aria-hidden /> : <Check aria-hidden />} {reviewed ? tr("Revisado") : tr("Marcar revisado")}
          </Button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto" onMouseUp={mode === "editar" ? undefined : onSelect} onScroll={() => sel && setSel(null)}>
        {sel ? (
          <div
            className="fixed z-50 flex items-center gap-1 rounded-container border border-line-strong bg-surface p-1 shadow-lg"
            style={{ left: sel.x, top: sel.y }}
            onMouseUp={(e) => e.stopPropagation()}
          >
            <span className="px-1.5 font-mono text-[11px] text-ink-faint">{sel.from === sel.to ? `L${sel.from}` : `L${sel.from}–${sel.to}`}</span>
            <Button size="sm" variant="secondary" onClick={askLines}>
              <MessageSquarePlus aria-hidden /> {tr("Pedir un cambio")}
            </Button>
            {onSendToChat ? (
              <Button size="sm" variant="secondary" onClick={linesToChat}>
                <MessageSquareShare aria-hidden /> {tr("Enviar al chat")}
              </Button>
            ) : null}
          </div>
        ) : null}
        {q.isLoading ? <p className="p-4 text-ui text-ink-muted">{tr("Abriendo…")}</p> : null}
        {q.error ? <p className="p-4 text-ui text-danger">{q.error instanceof Error ? q.error.message : String(q.error)}</p> : null}
        {f ? (
          mode === "editar" && f.editable ? (
            <Editor runId={runId} file={f} onSaved={() => (reloadFile(), onChange(), setMode("legible"))} />
          ) : mode === "cambios" && f.rows ? (
            <DiffView file={f} rows={f.rows} comments={comments} ask={ask} commentBox={commentBox} runId={runId} onChange={onChange} />
          ) : (
            <ReadableView runId={runId} file={f} comments={comments} inline={inline} ask={ask} commentBox={commentBox} onChange={onChange} />
          )
        ) : null}
      </div>

      <footer className="border-t border-line bg-surface p-2">
        {composer?.line === null ? (
          commentBox(null, null)
        ) : (
          <button type="button" onClick={() => ask(null, null)} className="inline-flex items-center gap-1.5 text-meta font-medium text-accent hover:underline">
            <MessageSquarePlus size={14} aria-hidden /> {tr("Comentario sobre todo el archivo")}
          </button>
        )}
      </footer>
    </section>
  );
}

/** Bloques de un markdown con la línea donde empiezan y terminan (para comentar por párrafo). */
function mdBlocks(text: string) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: { start: number; end: number; text: string }[] = [];
  let cur: { start: number; lines: string[] } | null = null;
  let fence = false;
  const push = () => {
    if (cur && cur.lines.some((l) => l.trim())) blocks.push({ start: cur.start, end: cur.start + cur.lines.length - 1, text: cur.lines.join("\n") });
    cur = null;
  };
  // Datos del encabezado (--- … ---) al principio: un solo bloque
  let skip = 0;
  if (lines[0]?.trim() === "---") {
    const close = lines.findIndex((l, k) => k > 0 && l.trim() === "---");
    if (close > 0) {
      blocks.push({ start: 1, end: close + 1, text: lines.slice(0, close + 1).join("\n") });
      skip = close + 1;
    }
  }
  lines.forEach((line, i) => {
    const n = i + 1;
    if (i < skip) return;
    if (/^\s*```/.test(line)) {
      if (!fence) {
        push();
        cur = { start: n, lines: [line] };
        fence = true;
      } else {
        cur?.lines.push(line);
        fence = false;
        push();
      }
      return;
    }
    if (fence) return void cur?.lines.push(line);
    if (!line.trim()) return push();
    if (/^#{1,6}\s/.test(line) || /^---\s*$/.test(line)) {
      push();
      blocks.push({ start: n, end: n, text: line });
      return;
    }
    if (!cur) cur = { start: n, lines: [] };
    cur.lines.push(line);
  });
  push();
  return blocks;
}

type Ask = (line: number | null, excerpt: string | null) => void;
type Box = (line: number | null, excerpt: string | null) => React.ReactNode;

function ReadableView({
  runId,
  file,
  comments,
  inline,
  ask,
  commentBox,
  onChange,
}: {
  runId: string;
  file: RevisionFileDetail;
  comments: RevisionComment[];
  inline: (from: number, to: number) => RevisionComment[];
  ask: Ask;
  commentBox: Box;
  onChange: () => void;
}) {
  const added = useMemo(() => new Set((file.rows ?? []).filter((r) => r.type === "add").map((r) => r.new!)), [file.rows]);
  const hl = useHighlight(file.after, file.path, file.kind === "code");
  const highlight = file.status === "cambiado";

  if (file.kind === "image") {
    return (
      <div className="grid gap-4 p-6 md:grid-cols-2">
        {file.status === "cambiado" ? <Figure title={tr("Antes")} src={rawUrl(runId, file.path, "before")} /> : null}
        {file.status !== "borrado" ? <Figure title={file.status === "cambiado" ? tr("Ahora") : tr("Imagen")} src={rawUrl(runId, file.path, "after")} /> : <Figure title={tr("Se borró")} src={rawUrl(runId, file.path, "before")} />}
      </div>
    );
  }
  if (file.kind === "office") return <OfficeViewer runId={runId} file={file} comments={comments} onChange={onChange} />;
  if (file.kind === "email" && file.status !== "borrado") return <EmailViewer runId={runId} file={file} comments={comments} onChange={onChange} />;
  if (file.after === null && file.before === null) {
    return (
      <div className="m-6 rounded-container border border-line bg-surface p-6 text-ui text-ink-muted">
        <p className="font-medium text-ink">{tr("Este tipo de archivo todavía no se puede ver acá.")}</p>
        <p className="mt-1">
          {tr("Abrilo con")} <strong>{tr("Abrir")}</strong> {tr("(arriba a la derecha) y dejá tus comentarios sobre todo el archivo (abajo).")}
        </p>
      </div>
    );
  }
  if (file.status === "borrado") {
    return (
      <div className="p-6">
        <p className="mb-3 rounded border border-danger/40 bg-danger-tint px-3 py-2 text-meta text-danger">{tr("El equipo borró este archivo. Así era antes:")}</p>
        <pre className="whitespace-pre-wrap rounded border border-line bg-surface p-4 font-mono text-[12px] text-ink-muted line-through decoration-danger/40">{file.before}</pre>
      </div>
    );
  }

  const text = file.after ?? "";
  if (file.kind === "markdown") {
    const blocks = mdBlocks(text);
    return (
      <article className="mx-auto max-w-3xl px-6 py-6">
        {file.status === "nuevo" ? <p className="mb-4 rounded border border-ok/40 bg-ok-tint px-3 py-1.5 text-meta text-ok">{tr("Archivo nuevo de esta sesión")}</p> : null}
        {blocks.map((b) => {
          const changed = highlight && Array.from({ length: b.end - b.start + 1 }, (_, k) => b.start + k).some((n) => added.has(n));
          const notes = inline(b.start, b.end);
          return (
            <div key={b.start} data-line-start={b.start} data-line-end={b.end} className="group relative -ml-9 pl-9">
              <div className={cn("rounded px-3 py-1", changed && "border-l-2 border-ok bg-ok-tint/40", notes.some((c) => c.status === "borrador") && "ring-1 ring-accent/40")}>
                <Markdown text={b.text} className="text-[15px] leading-7 text-ink" />
              </div>
              <button
                type="button"
                onClick={() => ask(b.start, b.text.slice(0, 300))}
                className="absolute top-1 left-1.5 inline-flex size-6 items-center justify-center rounded bg-accent text-white opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                title={tr("Comentar este párrafo")}
                aria-label={tr("Comentar este párrafo")}
              >
                <MessageSquarePlus size={13} aria-hidden />
              </button>
              <InlineComments comments={notes} runId={runId} onChange={onChange} />
              {commentBox(b.start, b.text.slice(0, 300))}
            </div>
          );
        })}
      </article>
    );
  }

  // Texto y código: renglón por renglón, con lo nuevo resaltado
  const lines = text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  return (
    <div className={cn("py-3 text-[12.5px] leading-6", file.kind === "code" ? "font-mono" : "font-mono")}>
      {file.status === "nuevo" ? <p className="mx-4 mb-2 rounded border border-ok/40 bg-ok-tint px-3 py-1.5 font-sans text-meta text-ok">{tr("Archivo nuevo de esta sesión")}</p> : null}
      {lines.map((l, i) => {
        const n = i + 1;
        const notes = inline(n, n);
        return (
          <div key={n}>
            <LineRow n={n} text={l} tokens={hl?.[i]} kind={highlight && added.has(n) ? "add" : "ctx"} onComment={() => ask(n, l)} />
            {notes.length ? (
              <div className="pl-14 pr-4 font-sans">
                <InlineComments comments={notes} runId={runId} onChange={onChange} />
              </div>
            ) : null}
            {commentBox(n, l) ? <div className="pl-14 pr-4 font-sans">{commentBox(n, l)}</div> : null}
          </div>
        );
      })}
    </div>
  );
}

function Figure({ title, src }: { title: string; src: string }) {
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-meta font-medium text-ink-muted">{title}</figcaption>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={title} className="max-h-[70vh] rounded border border-line bg-surface object-contain" />
    </figure>
  );
}

function LineRow({
  n,
  old,
  text,
  tokens,
  kind,
  onComment,
}: {
  n: number | null;
  old?: number | null;
  text: string;
  tokens?: HlToken[];
  kind: DiffRow["type"];
  onComment?: () => void;
}) {
  return (
    <div data-line={n ?? undefined} className={cn("group flex", kind === "add" ? "bg-ok-tint/60" : kind === "del" ? "bg-danger-tint/60" : "")}>
      {old !== undefined ? <span className="w-10 shrink-0 select-none pr-2 text-right text-ink-faint">{old ?? ""}</span> : null}
      <span className="w-10 shrink-0 select-none pr-2 text-right text-ink-faint">{n ?? ""}</span>
      <span className="w-5 shrink-0 select-none text-center text-ink-faint">{kind === "add" ? "+" : kind === "del" ? "−" : ""}</span>
      <span className={cn("min-w-0 flex-1 whitespace-pre-wrap break-words pr-10", kind === "del" ? "text-ink-muted line-through decoration-danger/40" : "text-ink")}>
        {tokens?.length
          ? tokens.map((t, k) => (
              <span key={k} className="hl-token" style={t.style}>
                {t.content}
              </span>
            ))
          : text || " "}
      </span>
      {onComment ? (
        <button
          type="button"
          onClick={onComment}
          className="mr-2 inline-flex size-5 shrink-0 items-center justify-center rounded bg-accent text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          title={tr("Comentar esta línea")}
          aria-label={tr("Comentar esta línea")}
        >
          <MessageSquarePlus size={12} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

function DiffView({
  file,
  rows,
  comments,
  ask,
  commentBox,
  runId,
  onChange,
}: {
  file: RevisionFileDetail;
  rows: DiffRow[];
  comments: RevisionComment[];
  ask: Ask;
  commentBox: Box;
  runId: string;
  onChange: () => void;
}) {
  const colored = file.kind === "code" || file.kind === "markdown";
  const hlAfter = useHighlight(file.after, file.path, colored);
  const hlBefore = useHighlight(file.before, file.path, colored);
  const tokensOf = (r: DiffRow) => (r.type === "del" ? (r.old ? hlBefore?.[r.old - 1] : undefined) : r.new ? hlAfter?.[r.new - 1] : undefined);
  // Lo igual lejos de los cambios se pliega (como en un editor)
  const changed = rows.map((r) => r.type !== "ctx");
  const near = rows.map((_, k) => changed.slice(Math.max(0, k - 3), k + 4).some(Boolean));
  const [expanded, setExpanded] = useState(false);
  const out: React.ReactNode[] = [];
  let hidden = 0;
  rows.forEach((r, k) => {
    if (!expanded && !near[k]) {
      hidden++;
      return;
    }
    if (hidden) {
      out.push(
        <button key={`h${k}`} type="button" onClick={() => setExpanded(true)} className="w-full bg-surface py-0.5 text-center font-sans text-[11px] text-ink-faint hover:text-ink">
          ⋯ {hidden} {tr("línea(s) sin cambios")}
        </button>,
      );
      hidden = 0;
    }
    const notes = r.new ? comments.filter((c) => c.line === r.new) : [];
    out.push(
      <div key={k}>
        <LineRow n={r.new} old={r.old} text={r.text} tokens={tokensOf(r)} kind={r.type} onComment={r.new ? () => ask(r.new, r.text) : undefined} />
        {notes.length ? (
          <div className="pl-24 pr-4 font-sans">
            <InlineComments comments={notes} runId={runId} onChange={onChange} />
          </div>
        ) : null}
        {r.new && commentBox(r.new, r.text) ? <div className="pl-24 pr-4 font-sans">{commentBox(r.new, r.text)}</div> : null}
      </div>,
    );
  });
  if (hidden) out.push(<p key="end" className="py-0.5 text-center font-sans text-[11px] text-ink-faint">⋯ {hidden} {tr("línea(s) sin cambios")}</p>);
  return <div className="py-3 font-mono text-[12.5px] leading-6">{out}</div>;
}

function Editor({ runId, file, onSaved }: { runId: string; file: RevisionFileDetail; onSaved: () => void }) {
  const [text, setText] = useState(file.after ?? "");
  const dirty = text !== (file.after ?? "");
  const save = useMutation({
    mutationFn: () => saveRevisionEdit(runId, file.path, text),
    onSuccess: () => (toast.success(tr("Guardado. El equipo lo va a tener en cuenta si le pedís cambios sobre este archivo.")), onSaved()),
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  return (
    <div className="flex h-full flex-col gap-2 p-4">
      <p className="text-meta text-ink-muted">{tr("Corregilo vos mismo. Al guardar queda como una versión tuya (se puede volver atrás) y el equipo trabaja sobre cómo lo dejaste.")}</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        spellCheck={file.kind !== "code"}
        className="min-h-[420px] flex-1 resize-none rounded border border-line-strong bg-surface p-3 font-mono text-[13px] leading-6 text-ink outline-none focus:border-accent"
      />
      <div className="flex gap-2">
        <Button onClick={() => save.mutate()} disabled={!dirty || save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />} {tr("Guardar")}
        </Button>
        <Button variant="ghost" onClick={() => setText(file.after ?? "")} disabled={!dirty}>
          {tr("Descartar cambios")}
        </Button>
      </div>
    </div>
  );
}

// ─── Comentarios ────────────────────────────────────────────────────────────

export function CommentComposer({
  runId,
  file,
  line,
  excerpt,
  anchor = null,
  replyTo = null,
  onDone,
}: {
  runId: string;
  file: string;
  line: number | null;
  excerpt: string | null;
  anchor?: string | null;
  /** Responder a lo que hizo el equipo: otra ronda sobre el mismo punto */
  replyTo?: string | null;
  onDone: () => void;
}) {
  const [text, setText] = useState("");
  const add = useMutation({
    mutationFn: () => addRevisionComment(runId, { file, line, excerpt, anchor, replyTo, text }),
    onSuccess: onDone,
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });
  return (
    <div className="my-2 rounded border border-accent bg-surface p-2 font-sans">
      <Textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) add.mutate();
          if (e.key === "Escape") onDone();
        }}
        rows={2}
        placeholder={
          replyTo
            ? tr("¿Qué le falta o qué tiene que hacer distinto? (Ctrl+Enter guarda)")
            : line || anchor
              ? tr("¿Qué hay que cambiar{v1}? (Ctrl+Enter guarda)", { v1: anchor ? ` en ${anchor}` : " " + tr("acá") })
              : tr("¿Qué hay que cambiar en este archivo? (Ctrl+Enter guarda)")
        }
      />
      <div className="mt-2 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          {tr("Cancelar")}
        </Button>
        <Button size="sm" onClick={() => add.mutate()} disabled={!text.trim() || add.isPending}>
          {replyTo ? tr("Agregar respuesta") : tr("Agregar comentario")}
        </Button>
      </div>
    </div>
  );
}

const C_STATUS: Record<CommentStatus, { label: string; cls: string }> = {
  borrador: { label: tr("sin enviar"), cls: "bg-accent-tint text-accent-text" },
  enviado: { label: tr("el equipo lo está haciendo"), cls: "bg-warn-tint text-warn" },
  respondido: { label: "hecho: revisalo", cls: "bg-ok-tint text-ok" },
  bloqueado: { label: tr("el equipo no pudo"), cls: "bg-danger-tint text-danger" },
  resuelto: { label: "resuelto", cls: "bg-neutral-tint text-ink-muted" },
};

export function InlineComments({ comments, runId, onChange }: { comments: RevisionComment[]; runId: string; onChange: () => void }) {
  if (!comments.length) return null;
  return (
    <div className="my-1 flex flex-col gap-1">
      {threads(comments).map((c) => (
        <CommentCard key={c.id} c={c} runId={runId} onChange={onChange} compact />
      ))}
    </div>
  );
}

/** Raíz del hilo de un comentario (el primero, al que responden los demás). */
function rootOf(c: RevisionComment, byId: Map<string, RevisionComment>) {
  let r = c;
  for (let k = 0; r.replyTo && byId.has(r.replyTo) && k < 20; k++) r = byId.get(r.replyTo)!;
  return r;
}

/** Los comentarios agrupados en hilos: cada respuesta debajo del comentario al que responde. */
function threadGroups(list: RevisionComment[]) {
  const byId = new Map(list.map((c) => [c.id, c]));
  const groups = new Map<string, RevisionComment[]>();
  for (const c of list) {
    const r = rootOf(c, byId);
    groups.set(r.id, [...(groups.get(r.id) ?? []), c]);
  }
  return [...groups.values()].map((g) => g.sort((a, b) => (a.round ?? 1) - (b.round ?? 1)));
}

const threads = (list: RevisionComment[]) => threadGroups(list).flat();

function CommentCard({ c, runId, onChange, compact = false, onOpen }: { c: RevisionComment; runId: string; onChange: () => void; compact?: boolean; onOpen?: () => void }) {
  const [editing, setEditing] = useState(false);
  const [replying, setReplying] = useState(false);
  const [diff, setDiff] = useState(false);
  const [text, setText] = useState(c.text);
  const run = (fn: () => Promise<unknown>) => fn().then(onChange, (err) => toast.error(err instanceof Error ? err.message : String(err)));
  const st = C_STATUS[c.status];
  const answered = (c.status === "respondido" || c.status === "bloqueado") && !c.followedUp;
  return (
    <div className={cn((c.round ?? 1) > 1 && "ml-4 border-l-2 border-line-strong pl-2")}>
      <div className={cn("rounded border bg-surface p-2 text-meta", c.status === "borrador" ? "border-accent/50" : "border-line", (c.status === "resuelto" || c.followedUp) && "opacity-70")}>
        <div className="flex flex-wrap items-center gap-1.5">
          {onOpen ? (
            <button type="button" onClick={onOpen} className="min-w-0 truncate font-mono text-[11px] text-accent hover:underline" title={c.file}>
              {c.file.split("/").pop()}
              {c.anchor ? ` · ${c.anchor}` : c.line ? `:${c.line}` : ""}
            </button>
          ) : c.anchor ? (
            <span className="font-mono text-[11px] text-ink-faint">{c.anchor}</span>
          ) : c.line ? (
            <span className="font-mono text-[11px] text-ink-faint">{tr("línea")} {c.line}</span>
          ) : (
            <span className="text-[11px] text-ink-faint">{tr("todo el archivo")}</span>
          )}
          {(c.round ?? 1) > 1 ? <span className="rounded bg-neutral-tint px-1.5 text-[10px] text-ink-muted">{tr("ronda")} {c.round}</span> : null}
          <span className={cn("rounded px-1.5 text-[10px] font-medium", st.cls)}>
            {c.followedUp ? tr("respondiste") : st.label}
            {c.task && c.status !== "borrador" ? ` · ${c.task}` : ""}
          </span>
          <div className="ml-auto flex items-center gap-0.5">
            {c.status === "borrador" && !editing ? (
              <>
                <button type="button" onClick={() => setEditing(true)} className="rounded p-0.5 text-ink-faint hover:text-ink" aria-label={tr("Editar comentario")}>
                  <Pencil size={12} />
                </button>
                <button type="button" onClick={() => run(() => deleteRevisionComment(runId, c.id))} className="rounded p-0.5 text-ink-faint hover:text-danger" aria-label={tr("Borrar comentario")}>
                  <Trash2 size={12} />
                </button>
              </>
            ) : null}
          </div>
        </div>
        {!compact && c.excerpt && (c.round ?? 1) === 1 ? <p className="mt-1 line-clamp-2 border-l-2 border-line-strong pl-2 text-[11px] text-ink-faint">{c.excerpt}</p> : null}
        {editing ? (
          <div className="mt-1">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} />
            <div className="mt-1 flex justify-end gap-1">
              <Button variant="ghost" size="sm" onClick={() => (setEditing(false), setText(c.text))}>
                <X aria-hidden />
              </Button>
              <Button size="sm" onClick={() => run(() => updateRevisionComment(runId, c.id, text)).then(() => setEditing(false))} disabled={!text.trim()}>
                {tr("Guardar")}
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-1 whitespace-pre-wrap text-ink">{c.text}</p>
        )}
        {c.status === "bloqueado" && c.reason ? <p className="mt-1 text-[11px] text-danger">{c.reason}</p> : null}
        {c.reply ? (
          <div className="mt-2 rounded bg-surface-sunk p-2">
            <p className="text-[11px] font-medium text-ink-muted">{tr("Respuesta de")} {c.reply.role}</p>
            <p className="mt-0.5 line-clamp-6 whitespace-pre-wrap text-[12px] text-ink">{c.reply.text}</p>
          </div>
        ) : null}
        {answered ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {c.task ? (
              <Button variant="secondary" size="sm" onClick={() => setDiff(true)}>
                <FileDiff aria-hidden /> {tr("Ver qué cambió")}
              </Button>
            ) : null}
            <Button variant="secondary" size="sm" onClick={() => setReplying((r) => !r)}>
              <MessageSquarePlus aria-hidden /> {tr("Responder")}
            </Button>
            {c.status === "respondido" ? (
              <Button size="sm" onClick={() => run(() => resolveRevisionComment(runId, c.id))}>
                <Check aria-hidden /> {tr("Resuelto")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      {replying ? (
        <CommentComposer
          runId={runId}
          file={c.file}
          line={c.line}
          excerpt={c.excerpt}
          anchor={c.anchor ?? null}
          replyTo={c.id}
          onDone={() => {
            setReplying(false);
            onChange();
          }}
        />
      ) : null}
      {diff && c.task ? <TaskDiffDialog runId={runId} file={c.file} task={c.task} onClose={() => setDiff(false)} /> : null}
    </div>
  );
}

/** Lo que cambió en el archivo la tarea que respondió un comentario (solo eso, no toda la corrida). */
function TaskDiffDialog({ runId, file, task, onClose }: { runId: string; file: string; task: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ["task-diff", runId, file, task], queryFn: () => getTaskDiff(runId, file, task) });
  const rows = q.data?.rows ?? null;
  const changed = rows?.filter((r) => r.type !== "ctx").length ?? 0;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{tr("Qué cambió")} {task}</DialogTitle>
          <DialogDescription>
            {file}
            {rows ? ` · ${changed} línea(s) distintas` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto rounded border border-line bg-surface-sunk py-2 font-mono text-[12.5px] leading-6">
          {q.isLoading ? <Loading className="px-3 font-sans" label={tr("Cargando…")} /> : null}
          {q.error ? <p className="px-3 font-sans text-ui text-danger">{q.error instanceof Error ? q.error.message : String(q.error)}</p> : null}
          {q.data?.binary ? (
            <p className="px-3 font-sans text-ui text-ink-muted">{tr("Es un documento (Word, Excel, PDF…): miralo en el Revisor, lo nuevo está resaltado.")}</p>
          ) : null}
          {rows && !changed ? <p className="px-3 font-sans text-ui text-ink-muted">{tr("Esa tarea no cambió este archivo.")}</p> : null}
          {rows && changed
            ? rows.map((r, k) => (rows.slice(Math.max(0, k - 3), k + 4).some((x) => x.type !== "ctx") ? <LineRow key={k} n={r.new} old={r.old} text={r.text} kind={r.type} /> : null))
            : null}
        </div>
        <DialogFooter>
          <Button onClick={onClose}>{tr("Cerrar")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CommentsPanel({
  runId,
  comments,
  current,
  onSelect,
  onChange,
}: {
  runId: string;
  comments: RevisionComment[];
  current: string | null;
  onSelect: (p: string) => void;
  onChange: () => void;
}) {
  const [scope, setScope] = useState<"todos" | "archivo">("todos");
  // Primero lo que espera algo de la persona (borradores y respuestas del equipo); cada hilo queda junto
  const order = { borrador: 0, respondido: 1, bloqueado: 2, enviado: 3, resuelto: 4 } as const;
  const shown = scope === "archivo" ? comments.filter((c) => c.file === current) : comments;
  const list = threadGroups(shown)
    .sort((a, b) => {
      const sa = Math.min(...a.map((c) => order[c.status]));
      const sb = Math.min(...b.map((c) => order[c.status]));
      return sa - sb || a[0].file.localeCompare(b[0].file) || (a[0].line ?? 0) - (b[0].line ?? 0);
    })
    .flat();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <h2 className="text-ui font-semibold text-ink">{tr("Comentarios")}</h2>
        <div className="ml-auto inline-flex rounded border border-line p-0.5 text-[11px]">
          {(["todos", "archivo"] as const).map((s) => (
            <button key={s} type="button" onClick={() => setScope(s)} className={cn("rounded px-1.5 py-0.5", scope === s ? "bg-surface-hover font-medium text-ink" : "text-ink-muted")}>
              {s === "todos" ? tr("Todos") : tr("Este archivo")}
            </button>
          ))}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
        {list.length ? (
          list.map((c) => <CommentCard key={c.id} c={c} runId={runId} onChange={onChange} onOpen={() => onSelect(c.file)} />)
        ) : (
          <div className="rounded border border-dashed border-line p-3 text-meta text-ink-faint">
            {tr("Pasá el mouse sobre un párrafo o una línea y tocá")} <MessageSquarePlus size={12} className="inline" aria-label={tr("comentar")} /> {tr("para pedir un cambio. Los comentarios se guardan como borrador hasta que tocás")} <strong>{tr("Enviar al equipo")}</strong>.
          </div>
        )}
      </div>
    </div>
  );
}
