"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, FilePlus2, Folder, FolderOpen, FolderPlus, ListCollapse, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { type DirEntry, type FileStatus, createProjectEntry, listProjectDir } from "@/lib/api/revision";
import { cn } from "@/lib/utils";
import { FileIcon } from "./FileIcon";
import { tr } from "@/i18n/text";

/**
 * Explorador del proyecto, como el de un editor: todas las carpetas y archivos (también lo que git ignora, ej. .env),
 * los que cambió la corrida marcados (N/M/B), crear archivos y carpetas, y se actualiza solo cada pocos segundos
 * (lo que se crea desde la terminal aparece).
 */

const MARK: Record<string, { label: string; cls: string }> = {
  nuevo: { label: "N", cls: "text-ok" },
  cambiado: { label: "M", cls: "text-warn" },
  borrado: { label: "B", cls: "text-danger" },
};

type Creating = { parent: string; type: "file" | "dir" } | null;

export function ExplorerTree({
  runId,
  current,
  changed,
  onSelect,
}: {
  runId: string;
  current: string | null;
  changed: Map<string, FileStatus>;
  onSelect: (path: string) => void;
}) {
  const qc = useQueryClient();
  const key = `opensoma.revisor.${runId}.carpetas`;
  const [open, setOpen] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(sessionStorage.getItem(key) ?? "[]"));
    } catch {
      return new Set();
    }
  });
  const [folder, setFolder] = useState("");
  const [creating, setCreating] = useState<Creating>(null);
  const saveOpen = (next: Set<string>) => {
    setOpen(next);
    try {
      sessionStorage.setItem(key, JSON.stringify([...next]));
    } catch {
      /* queda en memoria */
    }
  };
  const toggle = (path: string) => {
    const next = new Set(open);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    saveOpen(next);
    setFolder(path);
  };
  const refresh = () => qc.invalidateQueries({ queryKey: ["dir", runId] });
  const startCreate = (type: "file" | "dir") => {
    if (folder) saveOpen(new Set([...open, folder]));
    setCreating({ parent: folder, type });
  };
  const create = async (name: string) => {
    const c = creating;
    setCreating(null);
    if (!c || !name.trim()) return;
    const path = c.parent ? `${c.parent}/${name.trim()}` : name.trim();
    try {
      await createProjectEntry(runId, path, c.type);
      await refresh();
      if (c.type === "file") onSelect(path);
      else saveOpen(new Set([...open, path]));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  // Una carpeta (o un archivo dentro de ella) con cambios: se marca el nombre de la carpeta
  const dirtyDirs = new Set<string>();
  for (const p of changed.keys()) {
    const parts = p.split("/");
    for (let i = 1; i < parts.length; i++) dirtyDirs.add(parts.slice(0, i).join("/"));
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-0.5 border-b border-line px-2 py-1">
        <span className="mr-auto truncate text-[11px] font-semibold uppercase tracking-wide text-ink-faint" title={folder ? tr("Se crea en {folder}", { folder }) : tr("Se crea en la raíz del proyecto")}>
          {folder ? folder.split("/").pop() : tr("Proyecto")}
        </span>
        <IconBtn label={tr("Nuevo archivo")} onClick={() => startCreate("file")}>
          <FilePlus2 size={14} />
        </IconBtn>
        <IconBtn label={tr("Nueva carpeta")} onClick={() => startCreate("dir")}>
          <FolderPlus size={14} />
        </IconBtn>
        <IconBtn label={tr("Actualizar")} onClick={refresh}>
          <RefreshCw size={14} />
        </IconBtn>
        <IconBtn label={tr("Cerrar todas las carpetas")} onClick={() => (saveOpen(new Set()), setFolder(""))}>
          <ListCollapse size={14} />
        </IconBtn>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto py-1" onClick={(e) => e.target === e.currentTarget && setFolder("")}>
        <DirList
          runId={runId}
          dir=""
          depth={0}
          open={open}
          current={current}
          folder={folder}
          changed={changed}
          dirtyDirs={dirtyDirs}
          creating={creating}
          onToggle={toggle}
          onSelect={(p) => {
            setFolder(p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
            onSelect(p);
          }}
          onCreate={create}
        />
      </div>
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label} className="rounded p-1 text-ink-muted hover:bg-surface-hover hover:text-ink">
      {children}
    </button>
  );
}

type ListProps = {
  runId: string;
  dir: string;
  depth: number;
  open: Set<string>;
  current: string | null;
  folder: string;
  changed: Map<string, FileStatus>;
  dirtyDirs: Set<string>;
  creating: Creating;
  onToggle: (path: string) => void;
  onSelect: (path: string) => void;
  onCreate: (name: string) => void;
};

function DirList(props: ListProps) {
  const { runId, dir, depth, open, current, folder, changed, dirtyDirs, creating, onToggle, onSelect, onCreate } = props;
  const q = useQuery({ queryKey: ["dir", runId, dir], queryFn: () => listProjectDir(runId, dir), refetchInterval: 5000 });
  const pad = { paddingLeft: 8 + depth * 12 };
  if (q.isLoading) {
    return (
      <p className="flex items-center gap-1 py-1 text-meta text-ink-faint" style={pad}>
        <Loader2 size={12} className="animate-spin" aria-hidden /> {tr("Cargando…")}
      </p>
    );
  }
  if (q.error) return <p className="py-1 text-meta text-danger" style={pad}>{q.error instanceof Error ? q.error.message : String(q.error)}</p>;
  const entries: DirEntry[] = q.data?.entries ?? [];
  // Archivos borrados por la corrida: ya no están en la carpeta, pero se muestran para poder revisarlos
  const gone = [...changed.entries()]
    .filter(([p, st]) => st === "borrado" && (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "") === dir)
    .map(([p]) => ({ name: p.split("/").pop()!, path: p, type: "file" as const, kind: null }));
  return (
    <>
      {creating && creating.parent === dir ? <NewEntry type={creating.type} depth={depth} onDone={onCreate} /> : null}
      {[...entries, ...gone].map((e) =>
        e.type === "dir" ? (
          <div key={e.path}>
            <button
              type="button"
              onClick={() => onToggle(e.path)}
              title={e.path}
              className={cn("flex w-full items-center gap-1 py-[3px] pr-2 text-left text-meta hover:bg-surface-hover", folder === e.path ? "text-ink" : "text-ink-muted")}
              style={pad}
            >
              {open.has(e.path) ? <ChevronDown size={12} aria-hidden /> : <ChevronRight size={12} aria-hidden />}
              {open.has(e.path) ? <FolderOpen size={14} className="text-ink-faint" aria-hidden /> : <Folder size={14} className="text-ink-faint" aria-hidden />}
              <span className={cn("truncate", dirtyDirs.has(e.path) && "text-warn")}>{e.name}</span>
              {dirtyDirs.has(e.path) ? <span className="ml-auto size-1.5 shrink-0 rounded-full bg-warn" aria-label={tr("tiene cambios")} /> : null}
            </button>
            {open.has(e.path) ? <DirList {...props} dir={e.path} depth={depth + 1} /> : null}
          </div>
        ) : (
          <button
            key={e.path}
            type="button"
            onClick={() => onSelect(e.path)}
            title={e.path}
            className={cn(
              "flex w-full items-center gap-1.5 py-[3px] pr-2 text-left text-meta",
              current === e.path ? "bg-accent-tint text-ink" : "text-ink-muted hover:bg-surface-hover hover:text-ink",
            )}
            style={{ paddingLeft: 8 + depth * 12 + 16 }}
          >
            <FileIcon name={e.name} size={15} />
            <span className={cn("min-w-0 flex-1 truncate", changed.get(e.path) === "borrado" && "line-through", changed.has(e.path) && MARK[changed.get(e.path)!]?.cls)}>{e.name}</span>
            {changed.has(e.path) ? <span className={cn("w-3 shrink-0 text-center text-[10px] font-semibold", MARK[changed.get(e.path)!]?.cls)}>{MARK[changed.get(e.path)!]?.label}</span> : null}
          </button>
        ),
      )}
      {!entries.length && !gone.length && !(creating && creating.parent === dir) ? (
        <p className="py-[3px] text-[11px] text-ink-faint" style={{ paddingLeft: 8 + depth * 12 + 16 }}>
          {tr("(vacía)")}
        </p>
      ) : null}
    </>
  );
}

function NewEntry({ type, depth, onDone }: { type: "file" | "dir"; depth: number; onDone: (name: string) => void }) {
  const [name, setName] = useState("");
  return (
    <div className="flex items-center gap-1.5 py-[3px] pr-2" style={{ paddingLeft: 8 + depth * 12 + (type === "file" ? 16 : 0) }}>
      {type === "file" ? <FileIcon name={name || "archivo"} size={15} /> : <Folder size={14} className="text-ink-faint" aria-hidden />}
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") onDone(name);
          if (e.key === "Escape") onDone("");
        }}
        onBlur={() => onDone(name)}
        placeholder={type === "file" ? "nombre-del-archivo.ext" : "nombre-de-la-carpeta"}
        className="h-6 min-w-0 flex-1 rounded border border-accent bg-surface px-1.5 text-meta text-ink outline-none"
        aria-label={type === "file" ? tr("Nombre del archivo nuevo") : tr("Nombre de la carpeta nueva")}
      />
    </div>
  );
}
