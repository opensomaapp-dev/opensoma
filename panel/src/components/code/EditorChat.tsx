"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileCode2, Loader2, MessageSquarePlus, Send, SquareTerminal, X } from "lucide-react";
import { toast } from "sonner";
import { AttachButton, AttachDropZone, AttachmentTray, useAttachments } from "@/components/compose/attachments";
import { VoiceButton } from "@/components/compose/VoiceButton";
import { AgentMessage, UserMessage } from "@/components/revision/ChatPanel";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { ModelPicker } from "@/components/team/ModelPicker";
import { ToolSelect } from "@/components/runs/ToolSelect";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getAgentChat, listAgentChats, sendAgentChat, startAgentChat } from "@/lib/api/agent-chats";
import { getPreferences } from "@/lib/api/preferences";
import type { Tool } from "@/types/run";
import type { ToolId } from "@/types/team";
import { tr } from "@/i18n/text";

/** Algo que se le pasa al agente junto con el mensaje: código seleccionado o lo de la terminal. */
export type ChatContext = { id: string; label: string; path?: string; from?: number; to?: number; lang?: string; text: string; kind: "code" | "terminal" };

const contextText = (c: ChatContext) =>
  c.kind === "code" && !c.from
    ? tr("Archivo: `{path}` (leelo del proyecto)", { path: c.path })
    : c.kind === "terminal"
    ? c.text
    : `${tr("`{path}` (líneas {from}-{to}):", { path: c.path, from: c.from, to: c.to })}\n\`\`\`${c.lang ?? ""}\n${c.text}\n\`\`\``;

/**
 * Chat del editor (como el de Cursor): se elige la herramienta de IA (Claude Code, Codex…), se le suma como contexto
 * el código seleccionado (Ctrl+L) o un error de la terminal, y se le pide algo. Trabaja sobre el proyecto: si puede
 * editar, los cambios aparecen en el editor.
 */
export function EditorChat({
  contexts,
  setContexts,
  focusKey,
  currentFile,
  onClose,
}: {
  contexts: ChatContext[];
  setContexts: (fn: (c: ChatContext[]) => ChatContext[]) => void;
  focusKey: number;
  currentFile: string | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["agent-chats"], queryFn: listAgentChats, refetchInterval: 10000 });
  const [chatId, setChatId] = useState<string | null>(null);
  const [tool, setTool] = useState("");
  const [access, setAccess] = useState<"write" | "read-only">("write");
  // Modelo: vacío = el de la herramienta (o su modo auto). En un chat abierto, el cambio vale desde el próximo mensaje
  const [model, setModel] = useState<string | null>(null); // null = el del agente por defecto
  const [nextModel, setNextModel] = useState<string | null>(null);
  const [text, setText] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const att = useAttachments();
  const tools = (list.data?.tools ?? []).filter((t) => t.ready);
  // Sin elegir: el agente por defecto de la persona (si está listo) o la primera herramienta lista
  const prefs = useQuery({ queryKey: ["preferencias"], queryFn: getPreferences, staleTime: 30_000 });
  const preferred = tools.find((t) => t.id === prefs.data?.defaultTool)?.id;
  const chosen = tool || preferred || tools[0]?.id || "";
  const chosenModel = model ?? (chosen === prefs.data?.defaultTool ? (prefs.data?.defaultModel ?? "") : "");

  useEffect(() => {
    if (focusKey) requestAnimationFrame(() => box.current?.focus());
  }, [focusKey]);

  const chat = useQuery({
    queryKey: ["agent-chat", chatId],
    queryFn: () => getAgentChat(chatId!),
    enabled: Boolean(chatId),
    refetchInterval: (q) => (q.state.data && (q.state.data.status === "pendiente" || q.state.data.status === "trabajando") && !q.state.data.stale ? 1500 : false),
  });
  const c = chat.data;
  const working = Boolean(c && (c.status === "pendiente" || c.status === "trabajando") && !c.stale);

  // Cuando el agente responde, lo que cambió en el proyecto aparece en el editor y en el explorador
  const lastCount = useRef(0);
  useEffect(() => {
    const n = c?.messages.length ?? 0;
    if (n > lastCount.current && c?.messages.at(-1)?.from === "agente") {
      qc.invalidateQueries({ queryKey: ["code-dir"] });
      qc.invalidateQueries({ queryKey: ["code-git"] });
      qc.invalidateQueries({ queryKey: ["code-file"] });
    }
    lastCount.current = n;
  }, [c, qc]);

  const send = useMutation({
    mutationFn: async () => {
      const full = [text.trim(), ...contexts.map(contextText)].filter(Boolean).join("\n\n");
      if (chatId) return (await sendAgentChat(chatId, full, att.ids, nextModel ?? undefined), chatId);
      return (await startAgentChat({ tool: chosen, text: full, access, adjuntos: att.ids, model: chosenModel || null })).id;
    },
    onSuccess: (id) => {
      setText("");
      setNextModel(null);
      setContexts(() => []);
      att.clear();
      setChatId(id);
      qc.invalidateQueries({ queryKey: ["agent-chats"] });
      qc.invalidateQueries({ queryKey: ["agent-chat", id] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [c?.messages.length, c?.activity.length]);

  const canSend = Boolean((text.trim() || contexts.length || att.ids.length) && !working && !send.isPending && (chatId || chosen) && !att.uploading && !att.failed);
  const toolName = (id: string) => list.data?.tools.find((t) => t.id === id)?.name ?? id;
  const steps = (c?.activity ?? []).filter((a) => a.turn === (c?.messages.length ?? 0) && a.type === "actividad").slice(-5);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-1.5 border-b border-line px-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{tr("Chat")}</span>
        <div className="ml-auto flex items-center gap-1">
          {list.data?.items.length ? (
            <select
              value={chatId ?? ""}
              onChange={(e) => setChatId(e.target.value || null)}
              className="h-7 max-w-[150px] rounded border border-line bg-panel px-1 text-[11px] text-ink-muted"
              aria-label={tr("Chats anteriores")}
            >
              <option value="">{tr("Chats anteriores…")}</option>
              {list.data.items.map((x) => (
                <option key={x.id} value={x.id}>
                  {toolName(x.tool)}: {x.title}
                </option>
              ))}
            </select>
          ) : null}
          <button type="button" onClick={() => setChatId(null)} className="rounded p-1 text-ink-muted hover:bg-surface-hover hover:text-ink" title={tr("Chat nuevo")} aria-label={tr("Chat nuevo")}>
            <MessageSquarePlus size={14} />
          </button>
          <button type="button" onClick={onClose} className="rounded p-1 text-ink-muted hover:bg-surface-hover hover:text-ink" title={tr("Cerrar el chat (Ctrl+Shift+L)")} aria-label={tr("Cerrar el chat")}>
            <X size={14} />
          </button>
        </div>
      </div>

      {!chatId ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-2 py-2 text-meta text-ink-muted">
          <div className="flex min-w-0 flex-1 items-center gap-1">
            {tr("Con")}
            {tools.length ? (
              <ToolSelect
                value={chosen}
                onChange={(v) => (setTool(v), setModel(null))}
                tools={tools.map((t) => ({ id: t.id, name: t.id === prefs.data?.defaultTool ? tr("{name} (por defecto)", { name: t.name }) : t.name }))}
                size="sm"
                className="min-w-0 flex-1 bg-panel"
                ariaLabel={tr("Herramienta del chat")}
              />
            ) : (
              <span className="text-ink-faint">{list.isLoading ? tr("Cargando…") : tr("Ninguna herramienta lista")}</span>
            )}
          </div>
          <label className="flex items-center gap-1.5" title={tr("Si puede cambiar archivos del proyecto")}>
            <input type="checkbox" checked={access === "write"} onChange={(e) => setAccess(e.target.checked ? "write" : "read-only")} />
            {tr("Puede editar")}
          </label>
          {chosen ? (
            <div className="flex w-full min-w-0 items-center gap-1">
              <span className="shrink-0">{tr("Modelo")}</span>
              <div className="min-w-0 flex-1">
                <ModelPicker tool={chosen as ToolId} value={chosenModel} onChange={setModel} />
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="flex flex-col gap-1 border-b border-line px-2 py-1.5 text-meta text-ink">
          <div className="flex items-center gap-1.5">
            <ToolIcon tool={(c?.tool ?? "") as Tool} size={13} />
            <span className="font-medium">{toolName(c?.tool ?? "")}</span>
            <span className="text-ink-faint">· {c?.access === "write" ? tr("puede editar") : tr("solo lee")}</span>
          </div>
          {c ? (
            <div className="flex min-w-0 items-center gap-1 text-ink-muted">
              <span className="shrink-0">{tr("Modelo")}</span>
              <div className="min-w-0 flex-1">
                <ModelPicker tool={c.tool as ToolId} value={nextModel ?? c.model ?? ""} onChange={(v) => setNextModel(v)} />
              </div>
            </div>
          ) : null}
          {nextModel !== null && nextModel !== (c?.model ?? "") ? <span className="text-[11px] text-accent">{tr("Se usa desde el próximo mensaje.")}</span> : null}
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 py-3">
        {!chatId ? (
          <div className="rounded border border-dashed border-line p-3 text-meta leading-5 text-ink-faint">
            {tr("Seleccioná código y tocá")} <strong className="text-ink-muted">{tr("Agregar al chat")}</strong> {tr("(o")} <kbd className="rounded border border-line px-1 font-mono">Ctrl+L</kbd>{tr(") para pasárselo al agente con su archivo y sus líneas. Desde la terminal,")} <strong className="text-ink-muted">{tr("Enviar al chat")}</strong> {tr("le pasa un error. Después pedile lo que necesites: explicar, corregir, refactorizar, escribir tests…")}
          </div>
        ) : null}
        {c?.messages.map((m, i) =>
          m.from === "persona" ? <UserMessage key={i} message={m} /> : <AgentMessage key={i} message={{ ...m, role: m.model ? `${toolName(m.tool ?? c.tool)} · ${m.model}` : toolName(m.tool ?? c.tool) }} />,
        )}
        {working ? (
          <div className="rounded-container border border-accent/40 bg-panel px-3 py-2 text-[12.5px]">
            <p className="flex items-center gap-1.5 font-medium text-ink">
              <Loader2 size={12} className="animate-spin text-accent" aria-hidden /> {toolName(c?.tool ?? "")} {tr("está trabajando…")}
            </p>
            {steps.map((s, i) => (
              <p key={i} className="mt-0.5 truncate font-mono text-[11px] text-ink-muted" title={s.text}>
                {s.text}
              </p>
            ))}
          </div>
        ) : null}
        {c && (c.status === "fallo" || c.stale) ? (
          <p className="rounded border border-danger bg-danger-tint p-2 text-meta text-danger">{c.stale ? tr("Se cortó antes de responder: mandá el mensaje de nuevo.") : c.error}</p>
        ) : null}
        <div ref={end} />
      </div>

      <AttachDropZone state={att} className="border-t border-line p-2">
        {contexts.length ? (
          <div className="mb-1.5 flex flex-wrap gap-1">
            {contexts.map((x) => (
              <span key={x.id} className="inline-flex max-w-full items-center gap-1 rounded border border-line bg-surface-sunk py-0.5 pl-1.5 pr-0.5 text-[11px] text-ink" title={x.text.slice(0, 400)}>
                {x.kind === "terminal" ? <SquareTerminal size={11} className="shrink-0" /> : <FileCode2 size={11} className="shrink-0" />}
                <span className="truncate">{x.label}</span>
                <button type="button" onClick={() => setContexts((all) => all.filter((y) => y.id !== x.id))} className="rounded p-0.5 hover:bg-surface-hover" aria-label={tr("Quitar {label}", { label: x.label })}>
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>
        ) : null}
        <AttachmentTray state={att} />
        <Textarea
          ref={box}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && canSend) send.mutate();
          }}
          rows={4}
          placeholder={chatId ? tr("Seguí la conversación… (Ctrl+Enter envía)") : currentFile ? tr("¿Qué querés hacer? Ej.: explicá {v1} (Ctrl+Enter envía)", { v1: currentFile.split("/").pop() }) : tr("¿Qué querés hacer? (Ctrl+Enter envía)")}
          className="text-[13px]"
        />
        <div className="mt-1.5 flex items-center gap-2">
          <AttachButton state={att} disabled={working} />
          <VoiceButton value={text} onChange={setText} target={box} disabled={working} />
          {currentFile && !contexts.some((x) => x.path === currentFile && x.from === 0) ? (
            <button
              type="button"
              className="min-w-0 truncate text-[11px] text-accent hover:underline"
              title={tr("Le dice al agente en qué archivo estás (lo lee él)")}
              onClick={() => setContexts((all) => [...all, { id: `f${Date.now()}`, kind: "code", label: currentFile.split("/").pop() ?? currentFile, path: currentFile, from: 0, to: 0, text: "" }])}
            >
              {tr("+ archivo actual")}
            </button>
          ) : (
            <span className="flex-1" />
          )}
          <span className="flex-1" />
          <Button size="sm" onClick={() => send.mutate()} disabled={!canSend}>
            {send.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Send aria-hidden />} {tr("Enviar")}
          </Button>
        </div>
      </AttachDropZone>
    </div>
  );
}
