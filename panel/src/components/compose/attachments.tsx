"use client";

/* eslint-disable @next/next/no-img-element -- miniaturas de adjuntos servidos por la API local */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { File as FileIcon, FileText, Loader2, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

/**
 * Adjuntos de los chats con los agentes: botón 📎, pegar (Ctrl+V una captura) y arrastrar archivos. Cada archivo se
 * sube en partes a /api/attachments apenas se agrega; el mensaje se envía con los ids.
 */

export const MAX_FILES = 5;
export const MAX_BYTES = 20 * 1024 * 1024;
const PART = 512 * 1024;

export type Adjunto = { id: string; nombre: string; tipo: string; bytes: number };
type Pending = { key: string; file: File; preview: string | null; progress: number; done: Adjunto | null; error: string | null };

export const formatBytes = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

function toBase64(buf: ArrayBuffer) {
  let s = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function uploadFile(file: File, onProgress: (p: number) => void): Promise<Adjunto> {
  const partes = Math.max(1, Math.ceil(file.size / PART));
  let id: string | undefined;
  let last: Adjunto & { completo: boolean } = { id: "", nombre: file.name, tipo: file.type, bytes: file.size, completo: false };
  for (let i = 0; i < partes; i++) {
    const chunk = await file.slice(i * PART, (i + 1) * PART).arrayBuffer();
    const res = await fetch("/api/attachments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, nombre: file.name || "captura.png", tipo: file.type || undefined, bytes: file.size, parte: i, partes, datos: toBase64(chunk) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.message ?? tr("Error {status}", { status: res.status }));
    last = data;
    id = data.id;
    onProgress((i + 1) / partes);
  }
  if (!last.completo) throw new Error(tr("La subida no terminó"));
  return { id: last.id, nombre: last.nombre, tipo: last.tipo, bytes: last.bytes };
}

/** Estado de los adjuntos del mensaje que se está escribiendo. */
export function useAttachments() {
  const [items, setItems] = useState<Pending[]>([]);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => () => itemsRef.current.forEach((p) => p.preview && URL.revokeObjectURL(p.preview)), []);

  const add = useCallback((files: File[] | FileList | null | undefined) => {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    const room = MAX_FILES - itemsRef.current.length;
    if (room <= 0) return void toast.error(tr("Hasta {MAX_FILES} archivos por mensaje", { MAX_FILES }));
    if (list.length > room) toast.error(`Hasta ${MAX_FILES} archivos por mensaje: se agregan los primeros ${room}`);
    for (const raw of list.slice(0, room)) {
      if (raw.size > MAX_BYTES) {
        toast.error(tr("{v1} pesa más de 20 MB", { v1: raw.name || "El archivo" }));
        continue;
      }
      // Una captura pegada viene como "image.png": se le pone un nombre con la hora
      const file = raw.name && raw.name !== "image.png" ? raw : new File([raw], `captura-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`, { type: raw.type || "image/png" });
      const key = `${Date.now()}-${Math.random()}`;
      const preview = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
      setItems((s) => [...s, { key, file, preview, progress: 0, done: null, error: null }]);
      uploadFile(file, (progress) => setItems((s) => s.map((p) => (p.key === key ? { ...p, progress } : p))))
        .then((done) => setItems((s) => s.map((p) => (p.key === key ? { ...p, done, progress: 1 } : p))))
        .catch((err) => setItems((s) => s.map((p) => (p.key === key ? { ...p, error: err instanceof Error ? err.message : String(err) } : p))));
    }
  }, []);

  const remove = useCallback((key: string) => {
    setItems((s) => {
      const p = s.find((x) => x.key === key);
      if (p?.preview) URL.revokeObjectURL(p.preview);
      return s.filter((x) => x.key !== key);
    });
  }, []);

  const clear = useCallback(() => {
    setItems((s) => {
      s.forEach((p) => p.preview && URL.revokeObjectURL(p.preview));
      return [];
    });
  }, []);

  const uploading = items.some((p) => !p.done && !p.error);
  const failed = items.some((p) => p.error);
  return { items, add, remove, clear, uploading, failed, ids: items.filter((p) => p.done).map((p) => p.done!.id), count: items.length };
}

export type AttachmentsState = ReturnType<typeof useAttachments>;

/** Botón 📎 (abre el selector de archivos). */
export function AttachButton({ state, disabled }: { state: AttachmentsState; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={disabled || state.count >= MAX_FILES}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded text-ink-muted hover:bg-surface-hover hover:text-ink disabled:opacity-40"
        title={tr("Adjuntar archivos (también podés pegar una captura con Ctrl+V o arrastrar archivos)")}
        aria-label={tr("Adjuntar archivos")}
      >
        <Paperclip size={16} />
      </button>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          state.add(e.target.files);
          e.target.value = "";
        }}
      />
    </>
  );
}

/** Lo adjuntado al mensaje que se está escribiendo: miniaturas o chips, con avance y ✕. */
export function AttachmentTray({ state }: { state: AttachmentsState }) {
  if (!state.items.length) return null;
  return (
    <div className="flex flex-wrap gap-2 pb-2">
      {state.items.map((p) => (
        <div
          key={p.key}
          className={cn("group relative flex items-center gap-2 overflow-hidden rounded border bg-surface-sunk", p.error ? "border-danger" : "border-line", p.preview ? "size-16" : "h-10 max-w-[220px] px-2")}
          title={p.error ?? `${p.file.name} · ${formatBytes(p.file.size)}`}
        >
          {p.preview ? (
            <img src={p.preview} alt={p.file.name} className="size-full object-cover" />
          ) : (
            <>
              <FileText size={16} className="shrink-0 text-ink-muted" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] text-ink">{p.file.name}</span>
                <span className="block text-[10px] text-ink-faint">{p.error ? tr("falló") : formatBytes(p.file.size)}</span>
              </span>
            </>
          )}
          {!p.done && !p.error ? (
            <span className="absolute inset-x-0 bottom-0 h-1 bg-black/30">
              <span className="block h-full bg-accent transition-[width]" style={{ width: `${Math.round(p.progress * 100)}%` }} />
            </span>
          ) : null}
          {!p.done && !p.error && p.preview ? <Loader2 size={16} className="absolute inset-0 m-auto animate-spin text-white drop-shadow" aria-hidden /> : null}
          <button
            type="button"
            onClick={() => state.remove(p.key)}
            className="absolute right-0.5 top-0.5 inline-flex size-5 items-center justify-center rounded-full bg-black/60 text-white opacity-80 hover:opacity-100"
            aria-label={tr("Quitar {name}", { name: p.file.name })}
          >
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Zona del chat que recibe archivos arrastrados y capturas pegadas (Ctrl+V). Envuelve la caja del mensaje.
 */
export function AttachDropZone({ state, children, className }: { state: AttachmentsState; children: ReactNode; className?: string }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={cn("relative", className)}
      onPaste={(e) => {
        const files = Array.from(e.clipboardData?.files ?? []);
        if (files.length) {
          e.preventDefault();
          state.add(files);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer?.types.includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer?.files.length) return;
        e.preventDefault();
        setOver(false);
        state.add(e.dataTransfer.files);
      }}
    >
      {children}
      {over ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded border-2 border-dashed border-accent bg-accent-tint/60 text-ui font-medium text-accent-text">
          {tr("Soltá los archivos para adjuntarlos")}
        </div>
      ) : null}
    </div>
  );
}

/** Adjuntos de un mensaje ya enviado: imágenes como miniatura (abre en grande) y archivos como chip (se bajan). */
export function MessageAttachments({ adjuntos, className }: { adjuntos?: Adjunto[]; className?: string }) {
  if (!adjuntos?.length) return null;
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {adjuntos.map((a) =>
        a.tipo.startsWith("image/") ? (
          <a key={a.id} href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer" title={`${a.nombre} · ${formatBytes(a.bytes)}`} className="block overflow-hidden rounded border border-line">
            <img src={`/api/attachments/${a.id}`} alt={a.nombre} className="h-28 max-w-[220px] object-cover" />
          </a>
        ) : (
          <a
            key={a.id}
            href={`/api/attachments/${a.id}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex max-w-[240px] items-center gap-2 rounded border border-line bg-surface-sunk px-2 py-1.5 hover:border-line-strong"
            title={tr("Abrir {nombre}", { nombre: a.nombre })}
          >
            {/pdf|text/.test(a.tipo) ? <FileText size={16} className="shrink-0 text-ink-muted" aria-hidden /> : <FileIcon size={16} className="shrink-0 text-ink-muted" aria-hidden />}
            <span className="min-w-0">
              <span className="block truncate text-[12px] text-ink">{a.nombre}</span>
              <span className="block text-[10px] text-ink-faint">{formatBytes(a.bytes)}</span>
            </span>
          </a>
        ),
      )}
    </div>
  );
}

