"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Check, Clock3, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Pager, usePaged } from "@/components/ui/pager";
import { Textarea } from "@/components/ui/textarea";
import { listQuestions } from "@/lib/api/runs";
import type { OfficeRequest } from "@/lib/fs/shared-board-fs";
import { announceFloorNews } from "@/lib/floor-news";
import { floorLabel } from "@/lib/floor-names";
import { cn } from "@/lib/utils";
import { intlLocale, tr } from "@/i18n/text";
import { call } from "./SharedBoard";
import { SettingSwitch } from "./SettingSwitch";

/**
 * **Pedidos entre oficinas**: lo que una PC necesita de otra para seguir (un dato, un archivo, una decisión: lo que
 * sea). Sale del tablero compartido (`requests`, `board/shared.mjs` del motor), así que lo ven todas las PCs.
 *
 *  - **Pedir**: qué necesitás, a qué oficina (o a cualquiera) y, si una sesión de esta PC está frenada por una
 *    consulta, para cuál es: cuando llegue la respuesta, esa consulta se contesta sola y la sesión sigue.
 *  - **Lo que te piden**: lo respondés (con los archivos del proyecto donde está, si corresponde) o decís que
 *    **todavía no está** y qué frente lo va a entregar: queda en espera y se responde solo cuando ese frente termina.
 *  - **Lo que pediste**: en qué está cada uno, y retirarlo si ya no hace falta.
 *
 * La misma consulta que el tablero (no pregunta de más). La entrega a la sesión la hace el motor (`board/requests.mjs`).
 */
const card = "rounded-container border border-line bg-panel";
const select = "h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink";
const moment = (iso: string | null) => (iso ? new Intl.DateTimeFormat(intlLocale(), { dateStyle: "short", timeStyle: "short" }).format(new Date(iso)) : "");

function Status({ r }: { r: OfficeRequest }) {
  const [text, tone, Icon] =
    r.status === "answered"
      ? [tr("Respondido"), "border-ok text-ok", Check]
      : r.status === "waiting"
        ? [tr("Espera a {front}", { front: r.waitingFor ?? "" }), "border-warn text-warn", Clock3]
        : [tr("Sin responder"), "border-line-strong text-ink-muted", Send];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-meta font-medium", tone)}>
      <Icon size={11} aria-hidden /> {text}
    </span>
  );
}

export function Requests({ floors = [] }: { /** los nombres de las otras PCs de la cuenta */ floors?: string[] }) {
  const queryClient = useQueryClient();
  const board = useQuery({ queryKey: ["pisos", "tablero"], queryFn: () => call(), refetchInterval: 30_000 });
  const data = board.data;
  const [busy, setBusy] = useState(false);
  // Pedir
  const [text, setText] = useState("");
  const [to, setTo] = useState("");
  const [forQuestion, setForQuestion] = useState("");
  // Responder o dejar en espera: de a un pedido por vez
  const [replying, setReplying] = useState<{ id: string; mode: "answer" | "hold"; text: string; files: string; front: string } | null>(null);
  const pending = useQuery({ queryKey: ["consultas", "pendientes"], queryFn: () => listQuestions(null), refetchInterval: 30_000, enabled: Boolean(data?.shared) });

  const requests = data?.requests ?? [];
  const me = data?.floor ?? "";
  // Lo que le piden a esta PC (o a cualquiera) y sigue sin respuesta, primero; después lo que pidió esta PC; lo demás, al final
  const forMe = requests.filter((r) => r.from.floor !== me && r.status !== "answered" && (!r.to || r.to === me));
  const mine = requests.filter((r) => r.from.floor === me);
  const rest = requests.filter((r) => !forMe.includes(r) && !mine.includes(r));
  const ordered = [...forMe, ...[...mine].reverse(), ...[...rest].reverse()];
  const paged = usePaged(ordered, 6);
  // Un opensoma anterior no manda los pedidos: la sección no aparece
  if (!data?.shared || data.requests === undefined) return null;

  // Las oficinas a las que se les puede pedir: las de la cuenta y las que figuran en el tablero
  const known = [...new Set([...floors, ...data.tasks.flatMap((t) => [t.claim?.floor, t.doneBy?.floor, t.assignedTo]), ...requests.flatMap((r) => [r.from.floor, r.to])])].filter((f): f is string => Boolean(f) && f !== me);
  // Los frentes que todavía no terminaron: los que pueden entregar algo más adelante
  const openFronts = data.tasks.filter((t) => t.status !== "done");
  // Las consultas de esta PC que ya tienen un pedido en curso no se ofrecen de nuevo
  const asked = new Set(mine.filter((r) => r.status !== "answered").map((r) => `${r.run}:${r.question}`));
  const questions = (pending.data?.items ?? []).filter((q) => !asked.has(`${q.run}:${q.id}`));

  async function send(body: Record<string, unknown>, done: () => void) {
    setBusy(true);
    try {
      queryClient.setQueryData(["pisos", "tablero"], await call(body));
      announceFloorNews("tablero");
      done();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function ask() {
    const q = questions.find((x) => `${x.run}:${x.id}` === forQuestion);
    void send({ op: "ask", text, to: to || null, run: q?.run ?? null, question: q?.id ?? null }, () => {
      setText("");
      setForQuestion("");
      toast.success(tr("Pedido enviado: lo ven todas las oficinas del proyecto"));
    });
  }

  return (
    <section className={cn(card)} aria-label={tr("Pedidos entre oficinas")} id="pedidos-entre-oficinas">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <span className="text-ink-muted">
          <ArrowLeftRight size={16} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">{tr("Pedidos entre oficinas")}</h2>
          <p className="text-meta text-ink-muted">{tr("Lo que una oficina necesita de otra para seguir. Si todavía no está, el pedido espera y se responde solo cuando termina el ítem que lo entrega.")}</p>
        </div>
        {forMe.length ? <span className="rounded-full border border-warn px-2 py-0.5 text-meta font-medium text-warn">{tr("{n, plural, one {# para responder} other {# para responder}}", { n: forMe.length })}</span> : null}
      </div>
      <SettingSwitch
        on={data.autoAnswer !== false}
        busy={busy}
        label={tr("Esta oficina contesta sola lo que ya tiene")}
        onText={tr("Cuando te piden algo, la IA por defecto de esta PC mira lo que tu equipo ya hizo: si lo tiene, lo responde; si lo va a entregar un ítem, lo deja en espera. Es de solo lectura y lo intenta una vez por pedido.")}
        offText={tr("Los pedidos que te hagan otras oficinas te esperan a vos: los contestás acá.")}
        onChange={(on) => void send({ op: "auto", on }, () => {})}
      />

      <div className="grid grid-cols-1 gap-px bg-line lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* Pedir */}
        <form
          className="flex flex-col gap-2 bg-panel px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            ask();
          }}
        >
          <h3 className="text-meta font-medium text-ink-muted">{tr("Pedirle algo a otra oficina")}</h3>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={2000} placeholder={tr("Qué necesitás (un dato, un archivo, una decisión…)")} aria-label={tr("Qué necesitás de la otra oficina")} />
          <label className="flex flex-col gap-1 text-meta text-ink-muted">
            {tr("A qué oficina")}
            <select className={select} value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">{tr("A cualquiera que lo tenga")}</option>
              {known.map((f) => (
                <option key={f} value={f}>
                  {floorLabel(f)}
                </option>
              ))}
            </select>
          </label>
          {questions.length ? (
            <label className="flex flex-col gap-1 text-meta text-ink-muted">
              {tr("Es para una consulta que frena a una sesión de esta PC")}
              <select
                className={select}
                value={forQuestion}
                onChange={(e) => {
                  setForQuestion(e.target.value);
                  // Lo que preguntó el agente, de punto de partida para el pedido
                  const q = questions.find((x) => `${x.run}:${x.id}` === e.target.value);
                  if (q && !text.trim()) setText(q.question.slice(0, 2000));
                }}
              >
                <option value="">{tr("No: es un pedido suelto")}</option>
                {questions.map((q) => (
                  <option key={`${q.run}:${q.id}`} value={`${q.run}:${q.id}`}>
                    {q.from}
                    {q.task ? ` · ${q.task}` : ""}: {q.question.split("\n")[0].slice(0, 70)}
                  </option>
                ))}
              </select>
              <span className="text-ink-faint">{tr("Cuando llegue la respuesta, esa consulta se contesta sola y la sesión sigue.")}</span>
            </label>
          ) : null}
          <div>
            <Button type="submit" disabled={busy || text.trim().length < 3}>
              {tr("Pedir")}
            </Button>
          </div>
        </form>

        {/* Los pedidos */}
        <div className="bg-panel px-4 py-3">
          {!ordered.length ? <p className="text-meta text-ink-faint">{tr("Todavía no hay pedidos entre las oficinas de este proyecto.")}</p> : null}
          <ul className="flex flex-col gap-3">
            {paged.rows.map((r) => {
              const toMe = forMe.includes(r);
              const editing = replying?.id === r.id ? replying : null;
              return (
                <li key={r.id} className={cn("rounded border px-3 py-2", toMe ? "border-warn" : "border-line")}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] text-ink-faint">{r.id}</span>
                    <span className="min-w-0 flex-1 text-meta text-ink-muted">
                      {r.from.floor === me ? tr("Lo pediste a {to}", { to: r.to ? floorLabel(r.to) : tr("cualquier oficina") }) : tr("{from} le pide a {to}", { from: r.from.floor ? floorLabel(r.from.floor) : tr("Alguien"), to: r.to ? (r.to === me ? tr("esta PC") : floorLabel(r.to)) : tr("cualquier oficina") })}
                      {r.createdAt ? ` · ${moment(r.createdAt)}` : ""}
                    </span>
                    <Status r={r} />
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-ui text-ink">{r.text}</p>
                  {r.role ? <p className="mt-0.5 text-meta text-ink-faint">{tr("Lo necesita {role}{task}", { role: r.role, task: r.task ? ` (${r.task})` : "" })}</p> : null}
                  {r.status === "waiting" && r.hold ? (
                    <p className="mt-1 text-meta text-warn">
                      {tr("{pc} todavía no lo tiene: lo entrega {front}.", { pc: r.hold.by.floor ? floorLabel(r.hold.by.floor) : tr("La otra oficina"), front: r.waitingFor ?? "" })}
                      {r.hold.text ? ` ${r.hold.text}` : ""}
                    </p>
                  ) : null}
                  {r.answer ? (
                    <div className="mt-1.5 rounded bg-surface-sunk px-2 py-1.5">
                      <p className="text-meta text-ink-muted">
                        {r.answer.auto && r.answer.front
                          ? tr("Llegó sola al terminar {front} ({pc})", { front: r.answer.front, pc: floorLabel(r.answer.by.floor) })
                          : r.answer.auto
                            ? tr("Respondió sola {pc}, mirando lo que su equipo ya hizo (no la revisó una persona)", { pc: r.answer.by.floor ? floorLabel(r.answer.by.floor) : tr("otra oficina") })
                            : tr("Respondió {pc}", { pc: r.answer.by.floor ? floorLabel(r.answer.by.floor) : tr("otra oficina") })}
                        {r.answer.at ? ` · ${moment(r.answer.at)}` : ""}
                      </p>
                      <p className="whitespace-pre-wrap break-words text-ui text-ink">{r.answer.text}</p>
                      {r.answer.files.length ? <p className="mt-0.5 break-words font-mono text-[11px] text-ink-muted">{r.answer.files.join(" · ")}</p> : null}
                    </div>
                  ) : null}

                  {editing ? (
                    <form
                      className="mt-2 flex flex-col gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const files = editing.files.split(/[\n,]/).map((f) => f.trim()).filter(Boolean);
                        void send(editing.mode === "answer" ? { op: "answer", request: r.id, text: editing.text, files } : { op: "hold", request: r.id, front: editing.front, text: editing.text || null }, () => setReplying(null));
                      }}
                    >
                      {editing.mode === "hold" ? (
                        <label className="flex flex-col gap-1 text-meta text-ink-muted">
                          {tr("Qué ítem lo va a entregar")}
                          <select className={select} value={editing.front} onChange={(e) => setReplying({ ...editing, front: e.target.value })} autoFocus>
                            {openFronts.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.id} {t.title}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : null}
                      <Textarea
                        value={editing.text}
                        onChange={(e) => setReplying({ ...editing, text: e.target.value })}
                        rows={3}
                        maxLength={editing.mode === "answer" ? 4000 : 600}
                        autoFocus={editing.mode === "answer"}
                        placeholder={editing.mode === "answer" ? tr("La respuesta") : tr("Algo para quien espera (opcional)")}
                        aria-label={editing.mode === "answer" ? tr("La respuesta") : tr("Algo para quien espera (opcional)")}
                      />
                      {editing.mode === "answer" ? (
                        <Textarea value={editing.files} onChange={(e) => setReplying({ ...editing, files: e.target.value })} rows={2} placeholder={tr("Archivos del proyecto donde está, uno por línea (opcional)")} aria-label={tr("Archivos del proyecto donde está, uno por línea (opcional)")} />
                      ) : null}
                      <div className="flex gap-2">
                        <Button type="submit" disabled={busy || (editing.mode === "answer" ? !editing.text.trim() : !editing.front)}>
                          {editing.mode === "answer" ? tr("Responder") : tr("Dejar en espera")}
                        </Button>
                        <Button type="button" variant="ghost" onClick={() => setReplying(null)}>
                          {tr("Cancelar")}
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {r.from.floor !== me && r.status !== "answered" ? (
                        <>
                          <Button type="button" variant="secondary" disabled={busy} onClick={() => setReplying({ id: r.id, mode: "answer", text: "", files: "", front: "" })}>
                            {tr("Responder")}
                          </Button>
                          {openFronts.length ? (
                            <Button type="button" variant="ghost" disabled={busy} onClick={() => setReplying({ id: r.id, mode: "hold", text: "", files: "", front: r.waitingFor ?? openFronts[0].id })}>
                              {tr("Todavía no está")}
                            </Button>
                          ) : null}
                        </>
                      ) : null}
                      {r.from.floor === me && r.status !== "answered" ? (
                        <Button type="button" variant="ghost" disabled={busy} onClick={() => void send({ op: "cancel", request: r.id }, () => {})}>
                          {tr("Retirar el pedido")}
                        </Button>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <Pager {...paged.pager} label={tr("Páginas de los pedidos entre oficinas")} className="pt-2" />
        </div>
      </div>
    </section>
  );
}
