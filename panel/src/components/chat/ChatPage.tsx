"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { Copy, Loader2, MessageSquarePlus, PencilLine, Send, ShieldCheck, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Markdown } from "@/components/ui/markdown";
import { Textarea } from "@/components/ui/textarea";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { TOOL_LABEL } from "@/components/runs/run-parts";
import { cn } from "@/lib/utils";
import { ModelPicker } from "@/components/team/ModelPicker";
import { getPreferences } from "@/lib/api/preferences";
import type { ToolId } from "@/types/team";
import { type AgentChatMessage, type AgentChatSummary, deleteAgentChat, getAgentChat, listAgentChats, sendAgentChat, startAgentChat } from "@/lib/api/agent-chats";
import type { Tool } from "@/types/run";
import { AttachButton, AttachDropZone, AttachmentTray, MessageAttachments, useAttachments } from "./attachments";
import { VoiceButton } from "./VoiceButton";
import { Loading } from "@/components/feedback/Loading";
import { useCada } from "@/lib/live/live";
import { tr, dateLocale, intlLocale } from "@/i18n/text";

const clock = (at: string) => new Date(at).toLocaleTimeString(intlLocale(), { hourCycle: "h23", hour: "2-digit", minute: "2-digit" });

/**
 * Chat con las herramientas instaladas en la PC (Claude Code, Codex, Cursor…) sobre el proyecto abierto. Son las
 * mismas conversaciones que la pestaña Chat de la app del celular. Con adjuntos: 📎, pegar capturas y arrastrar.
 */
export function ChatPage() {
  // Con los avisos de cambios conectados, preguntar es solo el respaldo (ver lib/live/live.tsx)
  const cada = useCada();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["agent-chats"], queryFn: listAgentChats, refetchInterval: cada(5000) });
  const [chatId, setChatId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<AgentChatSummary | null>(null);
  const items = list.data?.items ?? [];

  async function remove() {
    if (!toDelete) return;
    try {
      await deleteAgentChat(toDelete.id);
      toast.success(tr("Chat eliminado"));
      if (chatId === toDelete.id) setChatId(null);
      setToDelete(null);
      await list.refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="flex h-full min-h-0">
      <aside className="flex w-72 shrink-0 flex-col border-r border-line bg-panel" aria-label={tr("Conversaciones")}>
        <div className="flex items-center gap-2 border-b border-line p-3">
          <h2 className="flex-1 text-[15px] font-semibold text-ink">{tr("Chats")}</h2>
          <Button size="sm" variant={chatId ? "secondary" : "primary"} onClick={() => setChatId(null)}>
            <MessageSquarePlus aria-hidden /> {tr("Nuevo")}
          </Button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {list.isLoading ? <li className="p-3 text-meta text-ink-muted"><Loading className="text-meta" label={tr("Cargando…")} /></li> : null}
          {!list.isLoading && !items.length ? <li className="p-3 text-meta text-ink-faint">{tr("Todavía no hay conversaciones.")}</li> : null}
          {items.map((c) => (
            <li key={c.id} className="group relative">
              <button
                type="button"
                onClick={() => setChatId(c.id)}
                className={cn("flex w-full items-start gap-2 border-b border-line px-3 py-2.5 pr-10 text-left hover:bg-surface-hover", chatId === c.id && "bg-surface-hover")}
              >
                <ToolIcon tool={c.tool as Tool} size={18} className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ui font-medium text-ink">{c.title || tr("Conversación")}</span>
                  <span className="block truncate text-meta text-ink-faint">
                    {c.status === "trabajando" || c.status === "pendiente" ? tr("respondiendo…") : c.last?.text || ""}
                  </span>
                </span>
                <span className="shrink-0 text-[11px] text-ink-faint">{formatDistanceToNow(new Date(c.updatedAt), { locale: dateLocale() })}</span>
              </button>
              <button
                type="button"
                onClick={() => setToDelete(c)}
                className="absolute right-2 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded text-ink-faint hover:bg-danger-tint hover:text-danger"
                title={tr("Eliminar el chat")}
                aria-label={tr("Eliminar el chat {v1}", { v1: c.title || "" })}
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      </aside>
      <Dialog open={Boolean(toDelete)} onOpenChange={(o) => !o && setToDelete(null)}>
        <DialogContent className="max-w-md border border-line bg-popover shadow-float sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-medium text-ink">{tr("¿Eliminar este chat?")}</DialogTitle>
            <DialogDescription className="text-ui text-ink-muted">
              «{toDelete?.title || tr("Conversación")}{tr("» se borra con sus mensajes y los archivos que adjuntaste. También desaparece del celular. No se puede deshacer. Lo que la herramienta haya cambiado en el proyecto no se toca.")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setToDelete(null)}>
              {tr("Cancelar")}
            </Button>
            <Button variant="destructive" onClick={remove}>
              <Trash2 aria-hidden /> {tr("Eliminar")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <section className="flex min-w-0 flex-1 flex-col bg-panel">
        {chatId ? (
          <Conversation
            key={chatId}
            id={chatId}
            onSent={() => qc.invalidateQueries({ queryKey: ["agent-chats"] })}
            onDelete={() => {
              const c = items.find((x) => x.id === chatId);
              if (c) setToDelete(c);
            }}
          />
        ) : (
          <NewChat
            tools={list.data?.tools ?? []}
            onCreated={(id) => {
              qc.invalidateQueries({ queryKey: ["agent-chats"] });
              setChatId(id);
            }}
          />
        )}
      </section>
    </div>
  );
}

function NewChat({ tools, onCreated }: { tools: { id: string; name: string; installed: boolean; ready: boolean }[]; onCreated: (id: string) => void }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [write, setWrite] = useState(false);
  const [model, setModel] = useState<string | null>(null); // null = el del agente por defecto
  const [text, setText] = useState("");
  const att = useAttachments();
  // Sin elegir: el agente por defecto de la persona (si está listo) o la primera lista
  const prefs = useQuery({ queryKey: ["preferencias"], queryFn: getPreferences, staleTime: 30_000 });
  const preferred = tools.find((t) => t.ready && t.id === prefs.data?.defaultTool)?.id;
  const tool = picked ?? preferred ?? tools.find((t) => t.ready)?.id ?? null;
  const chosenModel = model ?? (tool === prefs.data?.defaultTool ? (prefs.data?.defaultModel ?? "") : "");
  const canSend = Boolean(tool && (text.trim() || att.ids.length) && !att.uploading && !att.failed);

  async function send() {
    if (!tool || !canSend) return;
    try {
      const { id } = await startAgentChat({ tool, text: text.trim(), access: write ? "write" : "read-only", adjuntos: att.ids, model: chosenModel || null });
      att.clear();
      onCreated(id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 overflow-y-auto p-6">
      <div>
        <h2 className="text-[17px] font-semibold text-ink">{tr("Nuevo chat")}</h2>
        <p className="mt-1 text-ui text-ink-muted">{tr("Hablá con una de las herramientas instaladas en esta PC. Trabaja sobre el proyecto abierto y usa tu plan de esa herramienta.")}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        {tools.map((t) => (
          <button
            key={t.id}
            type="button"
            disabled={!t.ready}
            onClick={() => (setPicked(t.id), setModel(null))}
            className={cn(
              "flex items-center gap-2 rounded border p-3 text-left disabled:cursor-not-allowed disabled:opacity-45",
              tool === t.id ? "border-accent bg-accent-tint/40" : "border-line bg-panel hover:border-line-strong",
            )}
          >
            <ToolIcon tool={t.id as Tool} size={24} />
            <span className="min-w-0">
              <span className="block truncate text-ui font-medium text-ink">{t.name}</span>
              <span className="block text-meta text-ink-faint">
                {t.ready ? (t.id === prefs.data?.defaultTool ? tr("Lista · por defecto") : tr("Lista")) : t.installed ? tr("Sin sesión iniciada") : tr("No instalada")}
              </span>
            </span>
          </button>
        ))}
      </div>
      {tool ? (
        <div className="flex flex-col gap-1.5 rounded border border-line bg-panel p-3">
          <span className="text-ui font-medium text-ink">{tr("Modelo")}</span>
          <ModelPicker tool={tool as ToolId} value={chosenModel} onChange={setModel} size="md" />
          <span className="text-meta text-ink-faint">{tr("Automático usa el que tenga configurado la herramienta (en Cursor y Copilot, su modo auto).")}</span>
        </div>
      ) : null}
      <label className="flex items-start gap-2 rounded border border-line bg-panel p-3 text-ui text-ink">
        <input type="checkbox" className="mt-1" checked={write} onChange={(e) => setWrite(e.target.checked)} />
        <span>
          <span className="flex items-center gap-1.5 font-medium">
            {write ? <PencilLine size={14} aria-hidden /> : <ShieldCheck size={14} aria-hidden />} {tr("Puede modificar archivos del proyecto")}
          </span>
          <span className="block text-meta text-ink-faint">{tr("Sin tildar, solo lee el proyecto (y los archivos que adjuntes) y te explica qué cambiaría.")}</span>
        </span>
      </label>
      <Composer text={text} setText={setText} att={att} canSend={canSend} onSend={send} placeholder={tr("Tu primer mensaje… (Ctrl+Enter envía)")} />
    </div>
  );
}

function Conversation({ id, onSent, onDelete }: { id: string; onSent: () => void; onDelete: () => void }) {
  const chat = useQuery({
    queryKey: ["agent-chat", id],
    queryFn: () => getAgentChat(id),
    refetchInterval: (q) => (q.state.data && (q.state.data.status === "pendiente" || q.state.data.status === "trabajando") && !q.state.data.stale ? 2000 : 8000),
  });
  const [text, setText] = useState("");
  const [nextModel, setNextModel] = useState<string | null>(null); // cambio de modelo: vale desde el próximo mensaje
  const att = useAttachments();
  const d = chat.data;
  const busy = Boolean(d && (d.status === "pendiente" || d.status === "trabajando") && !d.stale);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [d?.messages.length, busy]);

  const canSend = Boolean((text.trim() || att.ids.length) && !busy && !att.uploading && !att.failed);
  async function send() {
    if (!canSend) return;
    try {
      await sendAgentChat(id, text.trim(), att.ids, nextModel ?? undefined);
      setNextModel(null);
      setText("");
      att.clear();
      onSent();
      await chat.refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }

  if (!d) return <p className="p-6 text-ui text-ink-muted">{chat.error ? String(chat.error) : tr("Cargando…")}</p>;
  const name = TOOL_LABEL[d.tool as Tool] ?? d.tool;
  const live = d.activity.filter((a) => a.turn === d.messages.length && a.type === "actividad").slice(-5);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <ToolIcon tool={d.tool as Tool} size={20} />
        <span className="text-ui font-semibold text-ink">{name}</span>
        <span className="rounded bg-neutral-tint px-1.5 py-0.5 text-[11px] text-ink-muted">{d.access === "write" ? tr("puede modificar") : tr("solo lee")}</span>
        <div className="flex min-w-0 max-w-xs flex-1 items-center gap-1 text-meta text-ink-muted" title={tr("Cambiar el modelo vale desde el próximo mensaje")}>
          <span className="shrink-0">{tr("Modelo")}</span>
          <div className="min-w-0 flex-1">
            <ModelPicker tool={d.tool as ToolId} value={nextModel ?? d.model ?? ""} onChange={(v) => setNextModel(v)} />
          </div>
        </div>
        {nextModel !== null && nextModel !== (d.model ?? "") ? <span className="text-[11px] text-accent">{tr("desde el próximo mensaje")}</span> : null}
        <Button variant="ghost" size="sm" className="ml-auto text-ink-muted hover:text-danger" onClick={onDelete} disabled={busy} title={busy ? tr("Esperá a que termine de responder") : tr("Eliminar este chat")}>
          <Trash2 aria-hidden /> {tr("Eliminar")}
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-4">
          {d.messages.map((m, i) => (m.from === "persona" ? <Mine key={i} m={m} /> : <Theirs key={i} m={m} name={name} tool={d.tool} />))}
          {busy ? (
            <div className="rounded-container border border-accent/40 bg-accent-tint/20 px-3 py-2 text-[12.5px]">
              <p className="flex items-center gap-1.5 font-medium text-ink">
                <Loader2 size={12} className="animate-spin text-accent" aria-hidden /> {name} {tr("está respondiendo…")}
              </p>
              {live.map((a, i) => (
                <p key={i} className="mt-0.5 truncate font-mono text-[11px] text-ink-muted" title={a.text}>
                  {a.text}
                </p>
              ))}
            </div>
          ) : null}
          {d.status === "fallo" || d.stale ? (
            <p className="rounded border border-danger bg-danger-tint p-2 text-meta text-danger">{d.stale ? tr("{name} se cortó antes de responder: mandá el mensaje de nuevo.", { name }) : d.error}</p>
          ) : null}
          <div ref={end} />
        </div>
      </div>
      <div className="border-t border-line">
        <div className="mx-auto max-w-3xl px-4 py-3">
          <Composer text={text} setText={setText} att={att} canSend={canSend} onSend={send} placeholder={busy ? tr("{name} está respondiendo…", { name }) : tr("Escribí… (Ctrl+Enter envía · pegá capturas con Ctrl+V)")} disabled={busy} />
        </div>
      </div>
    </div>
  );
}

/** Caja del mensaje con adjuntos (📎, pegar y arrastrar). */
function Composer({
  text,
  setText,
  att,
  canSend,
  onSend,
  placeholder,
  disabled,
}: {
  text: string;
  setText: (t: string) => void;
  att: ReturnType<typeof useAttachments>;
  canSend: boolean;
  onSend: () => Promise<void>;
  placeholder: string;
  disabled?: boolean;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  return (
    <AttachDropZone state={att}>
      <AttachmentTray state={att} />
      <Textarea
        ref={box}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && canSend) void onSend();
        }}
        rows={3}
        placeholder={placeholder}
        disabled={disabled}
      />
      <div className="mt-1.5 flex items-center gap-2">
        <AttachButton state={att} disabled={disabled} />
        <VoiceButton value={text} onChange={setText} target={box} disabled={disabled} />
        <span className="min-w-0 flex-1 truncate text-[11px] text-ink-faint">
          {att.uploading ? tr("Subiendo archivos…") : att.failed ? tr("Un archivo no se pudo subir: quitalo para enviar.") : tr("Hasta 5 archivos de 20 MB: capturas, PDF, planillas…")}
        </span>
        <Button size="sm" onClick={onSend} disabled={!canSend}>
          <Send aria-hidden /> {tr("Enviar")}
        </Button>
      </div>
    </AttachDropZone>
  );
}

function Mine({ m }: { m: AgentChatMessage }) {
  return (
    <div className="ml-auto flex max-w-[85%] flex-col items-end gap-1">
      <div className="rounded-container border border-line bg-surface-sunk px-3 py-2">
        {m.text ? <p className="whitespace-pre-wrap text-[13.5px] leading-6 text-ink">{m.text}</p> : null}
        <MessageAttachments adjuntos={m.adjuntos} className={m.text ? "mt-2" : ""} />
      </div>
      <span className="flex items-center gap-1 text-[11px] text-ink-faint">
        <User size={11} aria-hidden /> {tr("Vos ·")} {clock(m.at)}
      </span>
    </div>
  );
}

function Theirs({ m, name, tool }: { m: AgentChatMessage; name: string; tool: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1.5 text-[11px] text-ink-faint">
        <ToolIcon tool={tool as Tool} size={13} /> {name}
        {m.model ? <span className="font-mono">· {m.model}</span> : null} · {clock(m.at)}
        <button
          type="button"
          className="ml-1 rounded p-0.5 hover:bg-surface-hover hover:text-ink"
          title={tr("Copiar")}
          aria-label={tr("Copiar la respuesta")}
          onClick={async () => {
            await navigator.clipboard.writeText(m.text);
            toast.success(tr("Copiado"));
          }}
        >
          <Copy size={12} />
        </button>
      </div>
      <Markdown text={m.text} className="text-[13.5px] leading-6 text-ink" />
    </div>
  );
}
