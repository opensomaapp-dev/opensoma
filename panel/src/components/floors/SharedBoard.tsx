"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Check, Hand, ListTodo, Play, Plus, RotateCcw, Trash2, Undo2, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pager, usePaged } from "@/components/ui/pager";
import { Textarea } from "@/components/ui/textarea";
import { Loading } from "@/components/feedback/Loading";
import type { SharedBoard as Board, SharedOp, SharedTask } from "@/lib/fs/shared-board-fs";
import { cn } from "@/lib/utils";
import { dateLocale, tr } from "@/i18n/text";

/**
 * **El trabajo del proyecto**: el tablero compartido entre todas las PCs (`board/shared.mjs` del motor, por el
 * repositorio remoto). Acá van los trabajos grandes, los que se reparten: cada PC los ve, **toma** uno para que otra no
 * haga lo mismo, y lo da por terminado. No es el tablero de una sesión (ese sigue en «Avance»).
 *
 * Etapa 3 de «un proyecto, varias oficinas» (docs/es/arquitectura/18-propuesta-varias-oficinas.md).
 */
const card = "rounded-container border border-line bg-panel";

export async function call(body?: Record<string, unknown>): Promise<Board> {
  const r = await fetch("/api/shared-board", body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.message ?? tr("No se pudo leer"));
  return data as Board;
}

const ago = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : formatDistanceToNow(d, { addSuffix: true, locale: dateLocale() });
};
const who = (p: { account: string | null; floor: string | null } | null) => p?.floor ?? p?.account ?? tr("otra PC");

export function SharedBoard() {
  const queryClient = useQueryClient();
  // Los cambios de otras PCs no avisan: se vuelve a preguntar cada tanto (habla con el repositorio remoto)
  const board = useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => call(), refetchInterval: 30_000 });
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  async function run(op: SharedOp, input: Record<string, unknown> = {}, ok?: string) {
    setBusy(`${op}:${String(input.id ?? "")}`);
    try {
      queryClient.setQueryData(["pisos", "tablero"], await call({ op, ...input }));
      if (ok) toast.success(ok);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      // Si falló porque otra PC la cambió, que se vea cómo quedó
      void queryClient.invalidateQueries({ queryKey: ["pisos", "tablero"] });
      return false;
    } finally {
      setBusy(null);
    }
  }

  const data = board.data;
  const tasks = data?.tasks ?? [];
  const todo = tasks.filter((t) => t.status === "todo");
  const doing = tasks.filter((t) => t.status === "doing");
  const done = tasks.filter((t) => t.status === "done").sort((a, b) => String(b.doneAt ?? "").localeCompare(String(a.doneAt ?? "")));
  const donePaged = usePaged(done, 6);
  const todoPaged = usePaged(todo, 8);

  if (board.isLoading) {
    return (
      <section className={cn(card, "px-4 py-3")}>
        <Loading label={tr("Leyendo el tablero del proyecto…")} />
      </section>
    );
  }
  if (!data || !data.shared) return null; // sin repositorio remoto ya lo avisa la pantalla

  return (
    <section id="trabajo-del-proyecto" className={cn(card)} aria-label={tr("El trabajo del proyecto")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-ink-muted">
          <ListTodo size={16} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">{tr("El trabajo del proyecto")}</h2>
          <p className="text-meta text-ink-muted">{tr("Lo ven todas las PCs que tienen este repositorio. Tomá una tarea antes de empezarla, así otra PC no hace lo mismo.")}</p>
        </div>
        <Button type="button" variant="secondary" onClick={() => setAdding((v) => !v)}>
          <Plus aria-hidden /> {tr("Nueva tarea")}
        </Button>
      </div>

      {data.offline ? (
        <p className="flex items-start gap-2 border-b border-line px-4 py-2 text-meta text-warn" role="status">
          <WifiOff size={14} className="mt-0.5 shrink-0" aria-hidden />
          <span>
            {tr("No se pudo llegar al repositorio remoto: se muestra la última copia. Para cambiar algo hace falta conexión.")}
            {data.error ? <span className="block whitespace-pre-wrap text-ink-faint">{data.error.split("\n").slice(-2).join("\n")}</span> : null}
          </span>
        </p>
      ) : null}

      {adding ? (
        <form
          className="flex flex-col gap-2 border-b border-line px-4 py-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run("create", { title, description: description.trim() || null }, tr("Tarea creada: ya la ven las otras PCs"))) {
              setTitle("");
              setDescription("");
              setAdding(false);
            }
          }}
        >
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr("Qué hay que hacer (ej. Backend de turnos)")} maxLength={200} autoFocus aria-label={tr("Título de la tarea")} />
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder={tr("Detalle, si hace falta: alcance, de qué depende, dónde está la especificación")} rows={3} maxLength={8000} aria-label={tr("Detalle de la tarea")} />
          <div className="flex gap-2">
            <Button type="submit" disabled={busy !== null || title.trim().length < 3}>
              {busy === "create:" ? tr("Guardando…") : tr("Crear")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
              {tr("Cancelar")}
            </Button>
          </div>
        </form>
      ) : null}

      {!tasks.length ? <p className="px-4 py-4 text-ui text-ink-muted">{tr("Todavía no hay tareas. Creá las grandes (una por parte del proyecto) y repartilas entre las PCs.")}</p> : null}

      {tasks.length ? (
        <div className="grid grid-cols-1 gap-px bg-line lg:grid-cols-3">
          <Column title={tr("Por hacer")} count={todo.length}>
            {todoPaged.rows.map((t) => (
              <TaskRow key={t.id} task={t}>
                <Button type="button" variant="secondary" disabled={busy !== null || data.offline} onClick={() => void run("claim", { id: t.id }, tr("{id} es de esta PC", { id: t.id }))} title={tr("La marca como en curso en esta PC")}>
                  <Hand aria-hidden /> {busy === `claim:${t.id}` ? tr("Tomando…") : tr("Tomar")}
                </Button>
                <LaunchLink id={t.id} disabled={data.offline} />
                <IconAction label={tr("Quitar del tablero")} disabled={busy !== null || data.offline} onClick={() => void run("remove", { id: t.id })}>
                  <Trash2 size={14} aria-hidden />
                </IconAction>
              </TaskRow>
            ))}
            <Pager {...todoPaged.pager} label={tr("Páginas de tareas por hacer")} className="px-3 py-2" />
          </Column>
          <Column title={tr("En curso")} count={doing.length}>
            {doing.map((t) => {
              const mine = Boolean(t.claim?.floor && t.claim.floor === data.floor);
              return (
                <TaskRow key={t.id} task={t} detail={`${mine ? tr("En esta PC") : tr("La tiene {who}", { who: who(t.claim) })}${ago(t.claim?.at ?? null) ? ` · ${ago(t.claim?.at ?? null)}` : ""}`} tone={mine ? "accent" : undefined}>
                  {mine ? (
                    <>
                      <Button type="button" variant="secondary" disabled={busy !== null || data.offline} onClick={() => void run("finish", { id: t.id }, tr("{id} terminada", { id: t.id }))}>
                        <Check aria-hidden /> {busy === `finish:${t.id}` ? tr("Guardando…") : tr("Terminar")}
                      </Button>
                      {t.claim?.run ? (
                        <Link href={`/sessions/${t.claim.run}`} className="inline-flex h-control items-center rounded px-2 text-[13px] font-medium text-accent hover:underline">
                          {tr("Ver su sesión")}
                        </Link>
                      ) : (
                        <LaunchLink id={t.id} disabled={data.offline} />
                      )}
                      <IconAction label={tr("Soltarla (vuelve a «Por hacer»)")} disabled={busy !== null || data.offline} onClick={() => void run("release", { id: t.id })}>
                        <Undo2 size={14} aria-hidden />
                      </IconAction>
                    </>
                  ) : (
                    <IconAction
                      label={tr("Soltarla a la fuerza (si esa PC ya no la está haciendo)")}
                      disabled={busy !== null || data.offline}
                      onClick={() => {
                        if (window.confirm(tr("{id} la tiene {who}. ¿La soltás igual? Hacelo solo si esa PC ya no la está haciendo.", { id: t.id, who: who(t.claim) }))) void run("release", { id: t.id, force: true });
                      }}
                    >
                      <Undo2 size={14} aria-hidden />
                    </IconAction>
                  )}
                </TaskRow>
              );
            })}
          </Column>
          <Column title={tr("Terminadas")} count={done.length}>
            {donePaged.rows.map((t) => (
              <TaskRow key={t.id} task={t} detail={`${who(t.doneBy)}${ago(t.doneAt) ? ` · ${ago(t.doneAt)}` : ""}`} muted>
                <IconAction label={tr("Volver a abrirla")} disabled={busy !== null || data.offline} onClick={() => void run("reopen", { id: t.id })}>
                  <RotateCcw size={14} aria-hidden />
                </IconAction>
              </TaskRow>
            ))}
            <Pager {...donePaged.pager} label={tr("Páginas de tareas terminadas")} className="px-3 py-2" />
          </Column>
        </div>
      ) : null}
    </section>
  );
}

function Column({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col bg-panel">
      <h3 className="flex items-center gap-2 px-4 pb-1 pt-3 text-meta font-medium text-ink-muted">
        {title} <span className="rounded-full bg-surface-sunk px-1.5 tabular-nums text-ink-faint">{count}</span>
      </h3>
      <ul className="flex flex-col">{children}</ul>
    </div>
  );
}

function TaskRow({ task, detail, tone, muted, children }: { task: SharedTask; detail?: string; tone?: "accent"; muted?: boolean; children: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-1.5 border-t border-line px-4 py-2.5">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 shrink-0 font-mono text-[11px] text-ink-faint">{task.id}</span>
        <div className="min-w-0 flex-1">
          <p className={cn("text-ui", muted ? "text-ink-muted" : "text-ink")}>{task.title}</p>
          {task.description ? <p className="mt-0.5 line-clamp-3 whitespace-pre-wrap text-meta text-ink-muted">{task.description}</p> : null}
          {detail ? <p className={cn("mt-0.5 text-meta", tone === "accent" ? "text-accent-text" : "text-ink-faint")}>{detail}</p> : null}
          {task.note ? <p className="mt-0.5 text-meta text-ink-muted">{task.note}</p> : null}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 pl-8">{children}</div>
    </li>
  );
}

/** Lanzar una sesión atada a la tarea: al lanzarla se toma para esta PC y, al terminar, la sesión la da por hecha. */
function LaunchLink({ id, disabled }: { id: string; disabled?: boolean }) {
  if (disabled) return null;
  return (
    <Link
      href={"/sessions?tarea=" + encodeURIComponent(id)}
      title={tr("Lanzar una sesión para esta tarea: queda tomada por esta PC y, al terminar, se da por hecha sola")}
      className="inline-flex h-control items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-hover"
    >
      <Play size={14} aria-hidden /> {tr("Lanzar sesión")}
    </Link>
  );
}

function IconAction({ label, disabled, onClick, children }: { label: string; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="icon" disabled={disabled} onClick={onClick} title={label} aria-label={label}>
      {children}
    </Button>
  );
}
