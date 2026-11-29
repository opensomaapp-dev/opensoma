"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Copy, Loader2, MessageSquarePlus, RotateCcw, Send, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Markdown } from "@/components/ui/markdown";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { TOOL_LABEL } from "@/components/runs/run-parts";
import { getChat, listChats, retryChat, sendChatMessage, startChat, type ChatMessage } from "@/lib/api/chat";
import { AttachButton, AttachDropZone, AttachmentTray, MessageAttachments, useAttachments } from "@/components/compose/attachments";
import { VoiceButton } from "@/components/compose/VoiceButton";
import { cn } from "@/lib/utils";
import type { Tool } from "@/types/run";
import { tr, intlLocale } from "@/i18n/text";

/**
 * Chat con un agente del equipo (como el de un editor): se le pasa un error de la terminal o una pregunta, el rol
 * elegido lo revisa y corrige en el proyecto, y responde. Se sigue conversando sobre lo mismo.
 */
export function ChatPanel({
  runId,
  text,
  setText,
  focusKey,
}: {
  runId: string;
  /** El mensaje que se está escribiendo (lo completa también la terminal con "Enviar al chat") */
  text: string;
  setText: (t: string) => void;
  /** Cambia cuando llega algo de la terminal: se enfoca la caja del mensaje */
  focusKey: number;
}) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["chats", runId], queryFn: () => listChats(runId) });
  const [chatId, setChatId] = useState<string | null>(null);
  const [role, setRole] = useState<string>("");
  const box = useRef<HTMLTextAreaElement>(null);
  const att = useAttachments();
  const roles = list.data?.roles ?? [];
  // Un rol que escribe (puede corregir) por defecto
  const chosen = role || roles.find((r) => r.access === "write")?.id || roles[0]?.id || "";

  // Lo que llega de la terminal ya está en el mensaje: se enfoca para completarlo o enviarlo
  useEffect(() => {
    if (focusKey) requestAnimationFrame(() => box.current?.focus());
  }, [focusKey]);

  const chat = useQuery({
    queryKey: ["chat", runId, chatId],
    queryFn: () => getChat(runId, chatId!),
    enabled: Boolean(chatId),
    refetchInterval: (q) => (q.state.data && (q.state.data.status === "pendiente" || q.state.data.status === "trabajando") && !q.state.data.stale ? 2000 : false),
  });
  const c = chat.data;
  const working = Boolean(c && (c.status === "pendiente" || c.status === "trabajando") && !c.stale);
  // Cuando el agente responde, lo que cambió aparece en el Revisor
  const lastCount = useRef(0);
  useEffect(() => {
    const n = c?.messages.length ?? 0;
    if (n > lastCount.current && c?.messages.at(-1)?.from === "agente") {
      qc.invalidateQueries({ queryKey: ["revision", runId] });
      qc.invalidateQueries({ queryKey: ["revision-file", runId] });
      qc.invalidateQueries({ queryKey: ["dir", runId] });
    }
    lastCount.current = n;
  }, [c, qc, runId]);

  const send = useMutation({
    mutationFn: async () => {
      if (chatId) return (await sendChatMessage(runId, chatId, text, att.ids), chatId);
      return (await startChat(runId, chosen, text, att.ids)).id;
    },
    onSuccess: (id) => {
      setText("");
      att.clear();
      setChatId(id);
      qc.invalidateQueries({ queryKey: ["chats", runId] });
      qc.invalidateQueries({ queryKey: ["chat", runId, id] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });
  const retry = useMutation({
    mutationFn: () => retryChat(runId, chatId!),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["chat", runId, chatId] }),
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  const end = useRef<HTMLDivElement>(null);
  // (scrollIntoView devuelve una promesa en Chromium nuevo: el efecto no tiene que devolverla)
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [c?.messages.length, c?.activity.length]);
  const current = roles.find((r) => r.id === (c?.role ?? chosen));
  const canSend = Boolean((text.trim() || att.ids.length) && !working && !send.isPending && (chatId || chosen) && !att.uploading && !att.failed);
  const steps = (c?.activity ?? []).filter((a) => a.turn === (c?.messages.length ?? 0) && a.type === "actividad" && a.kind === "tool").slice(-6);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-2 py-1.5">
        {chatId ? (
          <span className="inline-flex min-w-0 items-center gap-1 text-meta text-ink">
            <Bot size={13} className="text-accent" aria-hidden /> <span className="truncate font-medium">{c?.role}</span>
            {current ? <ToolIcon tool={current.tool as Tool} size={12} /> : null}
          </span>
        ) : (
          <label className="flex min-w-0 flex-1 items-center gap-1 text-meta text-ink-muted">
            {tr("Con")}
            <select value={chosen} onChange={(e) => setRole(e.target.value)} className="h-7 min-w-0 flex-1 rounded border border-line-strong bg-surface px-1.5 text-meta text-ink" aria-label={tr("Agente del chat")}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.id} · {TOOL_LABEL[r.tool as Tool] ?? r.tool}
                  {r.access === "read-only" ? " " + tr("(solo lee)") : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="ml-auto flex items-center gap-1">
          {list.data?.items.length ? (
            <select
              value={chatId ?? ""}
              onChange={(e) => setChatId(e.target.value || null)}
              className="h-7 max-w-[140px] rounded border border-line bg-surface px-1 text-[11px] text-ink-muted"
              aria-label={tr("Chats anteriores")}
            >
              <option value="">{tr("Chats…")}</option>
              {list.data.items.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.role}: {x.title}
                </option>
              ))}
            </select>
          ) : null}
          {chatId ? (
            <button type="button" onClick={() => setChatId(null)} className="rounded p-1 text-ink-muted hover:bg-surface-hover hover:text-ink" title={tr("Chat nuevo")} aria-label={tr("Chat nuevo")}>
              <MessageSquarePlus size={14} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 py-3">
        {!chatId ? (
          <div className="rounded border border-dashed border-line p-3 text-meta text-ink-faint">
            {tr("Elegí un agente y escribile. Desde la terminal,")} <strong>{tr("Enviar al chat")}</strong> {tr("le pasa el error (lo que tengas seleccionado o las últimas líneas). El agente lo revisa, lo corrige en el proyecto y te cuenta qué hizo.")}
          </div>
        ) : null}
        {c?.messages.map((m, i) => (m.from === "persona" ? <UserMessage key={i} message={m} /> : <AgentMessage key={i} message={m} />))}
        {working ? (
          <div className="rounded-container border border-accent/40 bg-accent-tint/20 px-3 py-2 text-[12.5px]">
            <p className="flex items-center gap-1.5 font-medium text-ink">
              <Loader2 size={12} className="animate-spin text-accent" aria-hidden /> {c?.role} {tr("está trabajando…")}
            </p>
            {steps.map((s, i) => (
              <p key={i} className="mt-0.5 truncate font-mono text-[11px] text-ink-muted" title={s.text}>
                {s.text}
              </p>
            ))}
          </div>
        ) : null}
        {c && (c.status === "fallo" || c.stale) ? (
          <div className="rounded border border-danger bg-danger-tint p-2 text-meta text-danger">
            {c.stale ? tr("El agente se cortó antes de responder.") : c.error}
            <Button className="mt-1.5" variant="secondary" size="sm" onClick={() => retry.mutate()} disabled={retry.isPending}>
              <RotateCcw aria-hidden /> {tr("Reintentar")}
            </Button>
          </div>
        ) : null}
        <div ref={end} />
      </div>

      <AttachDropZone state={att} className="border-t border-line p-2">
        <AttachmentTray state={att} />
        <Textarea
          ref={box}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && canSend) send.mutate();
          }}
          rows={4}
          placeholder={chatId ? tr("Seguí la conversación… (Ctrl+Enter envía)") : tr("¿Qué querés que revise o corrija? (Ctrl+Enter envía)")}
          className="font-mono text-[12px]"
        />
        <div className="mt-1.5 flex items-center gap-2">
          <AttachButton state={att} disabled={working} />
          <VoiceButton value={text} onChange={setText} target={box} disabled={working} />
          <span className="min-w-0 flex-1 truncate text-[11px] text-ink-faint">
            {att.uploading ? tr("Subiendo archivos…") : att.failed ? tr("Un archivo no se pudo subir: quitalo para enviar.") : tr("Trabaja en el proyecto: puede cambiar archivos.")}
          </span>
          <Button size="sm" onClick={() => send.mutate()} disabled={!canSend}>
            {send.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} {tr("Enviar")}
          </Button>
        </div>
      </AttachDropZone>
    </div>
  );
}

const clock = (at: string) => new Date(at).toLocaleTimeString(intlLocale(), { hourCycle: "h23", hour: "2-digit", minute: "2-digit" });

/** Lo que escribió la persona: tarjeta compacta; un pegado largo (ej. un error de la terminal) se pliega. */
export function UserMessage({ message }: { message: ChatMessage }) {
  const { text, at } = message;
  const [open, setOpen] = useState(false);
  const long = text.split("\n").length > 10 || text.length > 900;
  return (
    <div className="rounded-container border border-line bg-surface-sunk">
      <div className="flex items-center gap-1.5 border-b border-line px-3 py-1.5 text-[11px] text-ink-faint">
        <User size={12} aria-hidden /> {tr("Vos")} <span className="ml-auto">{clock(at)}</span>
      </div>
      <div className={cn("relative px-3 py-2", long && !open && "max-h-44 overflow-hidden")}>
        {text ? <Markdown text={text} className="text-[13px] leading-6 text-ink" /> : null}
        <MessageAttachments adjuntos={message.adjuntos} className={text ? "mt-2" : ""} />
        {long && !open ? <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-surface-sunk to-transparent" /> : null}
      </div>
      {long ? (
        <button type="button" onClick={() => setOpen((o) => !o)} className="w-full border-t border-line py-1 text-[11px] font-medium text-accent hover:bg-surface-hover">
          {open ? tr("Ver menos") : tr("Ver todo")}
        </button>
      ) : null}
    </div>
  );
}

/** La respuesta del agente: a todo el ancho, sin globo, con quién respondió y para copiarla. */
export function AgentMessage({ message: m }: { message: { text: string; at: string; role?: string; tool?: string } }) {
  return (
    <article className="group">
      <header className="mb-1.5 flex items-center gap-1.5 text-[12px]">
        <span className="inline-flex size-6 items-center justify-center rounded-full bg-accent-tint text-accent">
          <Bot size={13} aria-hidden />
        </span>
        <span className="font-semibold text-ink">{m.role}</span>
        {m.tool ? (
          <span className="inline-flex items-center gap-1 text-ink-faint">
            <ToolIcon tool={m.tool as Tool} size={11} /> {TOOL_LABEL[m.tool as Tool] ?? m.tool}
          </span>
        ) : null}
        <span className="text-ink-faint">· {clock(m.at)}</span>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(m.text);
            toast.success(tr("Respuesta copiada"));
          }}
          className="ml-auto rounded p-1 text-ink-faint opacity-0 transition-opacity hover:bg-surface-hover hover:text-ink group-hover:opacity-100 focus-visible:opacity-100"
          title={tr("Copiar la respuesta")}
          aria-label={tr("Copiar la respuesta")}
        >
          <Copy size={13} />
        </button>
      </header>
      <Markdown
        text={m.text}
        className="gap-2.5 pl-7 text-[14px] leading-[1.65] text-ink [&_code]:text-[12.5px] [&_li]:my-0.5 [&_pre]:text-[12px] [&_strong]:text-ink"
      />
    </article>
  );
}
