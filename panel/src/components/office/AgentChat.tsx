"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Minus, Plus, RotateCcw, Send, X } from "lucide-react";
import { Markdown } from "@/components/ui/markdown";
import {
  AttachButton,
  AttachDropZone,
  AttachmentTray,
  MessageAttachments,
  useAttachments,
} from "@/components/chat/attachments";
import {
  getChat,
  listChats,
  retryChat,
  sendChatMessage,
  startChat,
} from "@/lib/api/chat";
import { cn } from "@/lib/utils";
import { actorScreen } from "@/lib/office/draw";
import { busyWith, chatExcerpt, tidyActivity, type OfficeWorld } from "@/lib/office/engine";
import { AgentAvatar, VosAvatar } from "./AgentAvatar";
import { HOLO, HoloFrame } from "./holo";
import { Agarre, Esquina, useVentana } from "./window";
import { tr, intlLocale } from "@/i18n/text";

/*
 * El chat con un agente, holográfico. Puede haber uno por agente: el que está abierto va al costado de la escena y
 * los demás quedan minimizados como pastillas abajo; si un agente responde mientras su chat está minimizado, su
 * pastilla avisa (late con una luz) hasta que lo abrís.
 *
 * Es el mismo chat de la pantalla de la sesión (`/api/runs/<id>/chat`), con archivos adjuntos (los mismos del panel:
 * botón, pegar una captura o arrastrar): la conversación queda guardada en la sesión y el agente trabaja con su
 * herramienta. Retoma el último chat con ese rol; «Nuevo» arranca otro. Cada chat sigue leyendo aunque esté minimizado
 * (así se entera de la respuesta).
 *
 * Es lo único de la Oficina que cambia algo (manda mensajes): todo lo demás solo mira. En la demo no se puede chatear.
 *
 * Es parte del juego, no una ventana aparte:
 * - **La espera se ve.** Mientras responde, la burbuja muestra lo que va haciendo su herramienta y cuánto lleva, y su
 *   robot lo dice en la escena (`onDoing`).
 * - **La respuesta, corta sobre el robot.** Con el chat minimizado, lo que respondió aparece en un globo sobre su robot
 *   (`GloboRespuesta`): cómo empieza y «Ver completo», que despliega el chat.
 * - **Pedidos rápidos** (`RAPIDOS`): lo que más se le pregunta a un agente, de un toque.
 */

/** Lo que más se le pide a un agente: el botón y el mensaje que le llega. */
const RAPIDOS = (): { label: string; text: string }[] => [
  { label: tr("¿En qué andás?"), text: tr("Contame en pocas líneas en qué estás y qué te falta.") },
  { label: tr("Resumime lo último"), text: tr("Resumime en pocas líneas lo último que hiciste en esta sesión.") },
  { label: tr("Explicame el cambio"), text: tr("Explicame, simple y corto, qué cambiaste y por qué.") },
  { label: tr("¿Algún problema?"), text: tr("¿Encontraste algún problema o algo que yo tenga que decidir? Contestá corto.") },
];

/** Cuánto queda el globo de la respuesta sobre el robot si no lo tocás (la pastilla sigue avisando). */
const GLOBO_MS = 25_000;

export function ChatAgente({
  world,
  runId,
  role,
  tool,
  model,
  minimized,
  onMinimize,
  onRestore,
  onClose,
  onBusy,
  onDoing,
  onKnock,
  stage,
}: {
  world: OfficeWorld;
  /** La sesión (`null` en la demo). */
  runId: string | null;
  role: string;
  tool: string | null;
  model: string | null;
  minimized: boolean;
  onMinimize: () => void;
  onRestore: () => void;
  onClose: () => void;
  /** Avisa cuando el agente empieza o termina de responder (en la oficina va a su puesto a trabajar); al terminar, con lo que respondió. */
  onBusy?: (busy: boolean, answer?: string | null) => void;
  /** Lo que va haciendo para responder (en la oficina, su robot lo dice). */
  onDoing?: (text: string) => void;
  /** La caja de la escena: el globo de la respuesta se ubica sobre el robot, dentro de ella. */
  stage?: React.RefObject<HTMLDivElement | null>;
  /** Le quisiste escribir mientras está con un paso de la sesión (en la oficina, el robot te avisa desde su puesto). */
  onKnock?: () => void;
}) {
  const qc = useQueryClient();
  const att = useAttachments();
  // El chat abierto: el último con este rol, o uno nuevo (`null`) si se pidió empezar otro
  const [chatId, setChatId] = useState<string | null | undefined>(undefined);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ["oficina", "chats", runId],
    queryFn: () => listChats(runId!),
    enabled: Boolean(runId),
  });
  const lastOfRole =
    list.data?.items
      .filter((c) => c.role === role)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.id ?? null;
  const current = chatId === undefined ? lastOfRole : chatId;
  const detail = useQuery({
    queryKey: ["oficina", "chat", runId, current],
    queryFn: () => getChat(runId!, current!),
    enabled: Boolean(runId && current),
    // Mientras espera la respuesta (pendiente o trabajando), seguido (también minimizado: así avisa cuando responde); si
    // no, de vez en cuando
    refetchInterval: (q) => (q.state.data?.status === "trabajando" || q.state.data?.status === "pendiente" ? 2500 : 10_000),
    // También con la ventana en segundo plano: el aviso de «respondió» tiene que estar listo al volver
    refetchIntervalInBackground: true,
  });
  const chat = detail.data;
  const working = chat?.status === "trabajando" && !chat.stale;
  const failed = Boolean(chat && (chat.status === "fallo" || chat.stale));

  // El robot trabaja en su puesto desde que mandás el mensaje hasta que responde (y deja de hacerlo si se cierra el chat)
  // Espera la respuesta desde que mandaste el mensaje: el chat queda «pendiente» unos segundos hasta que el agente
  // arranca, y recién después pasa a «trabajando» (si solo se miraba eso, el robot llegaba a su puesto al final)
  const awaiting = Boolean(chat && !failed && chat.messages.at(-1)?.from === "persona");
  const busy = sending || working || awaiting;
  const lastMessage = chat?.messages.at(-1);
  useEffect(() => {
    onBusy?.(busy, !busy && lastMessage?.from === "agente" ? lastMessage.text : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);
  // Lo que va haciendo para este mensaje (lo que informa su herramienta, prolijo), lo último al final. Solo lo de
  // después de tu mensaje: un intento anterior que falló no es de ahora
  const askedIso = lastMessage?.from === "persona" ? lastMessage.at : null;
  const doing = busy && askedIso
    ? (chat?.activity ?? [])
        .filter((x) => x.type === "actividad" && x.at >= askedIso)
        .map((x) => ({ at: x.at, text: tidyActivity(x.text) }))
        .filter((x): x is { at: string; text: string } => Boolean(x.text))
        .slice(-3)
    : [];
  const doingNow = doing.at(-1)?.text ?? null;
  useEffect(() => {
    if (doingNow) onDoing?.(doingNow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doingNow]);
  // Cuánto lleva esperando (desde tu mensaje): un reloj que solo corre mientras responde
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!busy) return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [busy]);
  const askedAt = askedIso ? new Date(askedIso).getTime() : null;
  const waited = busy && askedAt ? Math.max(0, Math.round((now - askedAt) / 1000)) : null;
  useEffect(
    () => () => onBusy?.(false),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Ocupado: está con un paso de la sesión (no por este chat). No se le puede escribir hasta que termine: su
  // herramienta correría dos veces a la vez sobre los mismos archivos. El mundo de la oficina no es estado de React
  // (cambia solo, con cada evento), por eso se lo mira cada tanto; es una lectura local, no un pedido al servidor.
  const [occupied, setOccupied] = useState<{ task: string | null } | null>(null);
  const [freed, setFreed] = useState(false);
  const [shake, setShake] = useState(0);
  useEffect(() => {
    if (!runId) return;
    const look = () => {
      const now = busy ? null : busyWith(world, role);
      setOccupied((was) => {
        if (was && !now) setFreed(true);
        return was?.task === now?.task && Boolean(was) === Boolean(now) ? was : now;
      });
    };
    look();
    const iv = setInterval(look, 500);
    return () => clearInterval(iv);
  }, [world, role, runId, busy]);
  // «Ya está libre» se va solo
  useEffect(() => {
    if (!freed) return;
    const to = setTimeout(() => setFreed(false), 6000);
    return () => clearTimeout(to);
  }, [freed]);
  const knock = () => {
    setShake((n) => n + 1);
    onKnock?.();
  };

  // Respuestas sin ver: las del agente que llegaron mientras estaba minimizado
  const answers = chat?.messages.filter((m) => m.from === "agente").length ?? 0;
  const [seen, setSeen] = useState(answers);
  if (!minimized && seen !== answers) setSeen(answers);
  const unread = minimized && answers > seen;
  // El globo sobre el robot con la última respuesta sin ver (hasta que lo cerrás, lo abrís o pasa un rato)
  const [hidden, setHidden] = useState(0);
  const globo = unread && hidden !== answers && lastMessage?.from === "agente" ? chatExcerpt(lastMessage.text, 220) : "";
  useEffect(() => {
    if (!globo) return;
    const to = setTimeout(() => setHidden(answers), GLOBO_MS);
    return () => clearTimeout(to);
  }, [globo, answers]);

  // Abajo de todo cuando llega algo nuevo
  const bottom = useRef<HTMLDivElement>(null);
  const count = (chat?.messages.length ?? 0) + (working ? 1 : 0);
  useEffect(() => {
    if (!minimized) bottom.current?.scrollIntoView({ block: "end" });
  }, [count, current, minimized]);

  const canSend = Boolean(
    runId &&
    (text.trim() || att.ids.length) &&
    !sending &&
    !working &&
    !occupied &&
    !att.uploading &&
    !att.failed,
  );
  /** Manda lo escrito, o un pedido rápido (`preset`). */
  const send = async (preset?: string) => {
    // Ocupado: no se manda (lo escrito queda para cuando termine) y el agente avisa
    if (occupied && (preset || text.trim() || att.ids.length)) return knock();
    if (!runId) return;
    if (preset ? sending || working || att.uploading : !canSend) return;
    const body = preset ?? text.trim();
    setSending(true);
    setError(null);
    try {
      const files = preset ? [] : att.ids;
      if (current) await sendChatMessage(runId, current, body, files);
      else {
        const { id } = await startChat(runId, role, body, files);
        setChatId(id);
        await qc.invalidateQueries({ queryKey: ["oficina", "chats", runId] });
      }
      if (!preset) {
        setText("");
        att.clear();
      }
      await qc.invalidateQueries({ queryKey: ["oficina", "chat", runId] });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : tr("No se pudo mandar el mensaje"),
      );
    } finally {
      setSending(false);
    }
  };

  // Desplegado se mueve y se agranda (`window.tsx`); si nunca lo tocaste, va a la derecha, de alto entero. Es uno
  // solo para todos los chats: hay uno desplegado a la vez.
  const v = useVentana("chat", [300, 260]);

  // Minimizado: una pastilla con su robot; late si el agente respondió y no lo viste
  if (minimized) {
    return (
      // Al pasar el mouse (o con el foco del teclado) aparece una ✕ arriba para cerrar el chat
      <>
      {globo && stage && <GloboRespuesta world={world} role={role} stage={stage} text={globo} onOpen={onRestore} onDismiss={() => setHidden(answers)} />}
      <span className="group pointer-events-auto relative inline-flex">
        <button
          type="button"
          onClick={onRestore}
          title={
            unread
              ? tr("{role} te respondió", { role })
              : working
                ? tr("{role} está trabajando", { role })
                : tr("Abrir el chat con {role}", { role })
          }
          className={cn(
            "oficina-holo-item pointer-events-auto relative flex items-center gap-2 rounded-full py-1 pr-3 pl-1 text-meta",
            unread && "oficina-chat-alerta",
          )}
          style={{
            color: HOLO.text,
            background: "rgba(255, 255, 255, 0.92)",
            border: `1px solid ${unread ? "#b7791f" : failed ? "#d64545" : HOLO.line}`,
            boxShadow: unread
              ? "0 0 16px rgba(183, 121, 31,.6)"
              : "0 0 12px rgba(47, 111, 237,.25)",
          }}
        >
          <style>{`@keyframes oficina-chat-alerta { 0%,100% { box-shadow: 0 0 6px rgba(183, 121, 31,.4); } 50% { box-shadow: 0 0 22px rgba(183, 121, 31,.95); } }
.oficina-chat-alerta { animation: oficina-chat-alerta 1.2s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .oficina-chat-alerta { animation: none; } }`}</style>
          <AgentAvatar world={world} role={role} size={30} active={working} />
          <span className="max-w-[120px] truncate font-medium">{role}</span>
          {unread ? (
            <span
              className="rounded-full px-1.5 text-[10px] font-semibold"
              style={{ background: "#b7791f", color: "#1a1406" }}
            >
              {answers - seen === 1 ? tr("respondió") : tr("{v1} nuevas", { v1: answers - seen })}
            </span>
          ) : working ? (
            <Loader2
              size={12}
              className="animate-spin"
              style={{ color: "#1d74d6" }}
              aria-label={tr("trabajando")}
            />
          ) : failed ? (
            <span
              className="size-2 rounded-full"
              style={{ background: "#d64545" }}
              aria-label={tr("se cortó")}
            />
          ) : null}
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label={tr("Cerrar el chat con {role}", { role })}
          title={tr("Cerrar el chat (la conversación queda guardada en la sesión)")}
          className="absolute -top-2 -right-2 inline-flex size-5 items-center justify-center rounded-full opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:!opacity-100"
          style={{
            background: "#0a1218",
            border: `1px solid ${HOLO.line}`,
            color: HOLO.text,
            boxShadow: "0 0 8px rgba(47, 111, 237,.4)",
          }}
        >
          <X size={11} aria-hidden />
        </button>
      </span>
      </>
    );
  }

  const rapidos = runId && !busy && !occupied && !text.trim() && !att.ids.length ? RAPIDOS() : [];
  return (
    <div data-ventana {...v.bind} className={cn("pointer-events-auto", v.rect ? "absolute" : "relative h-full")} style={v.style}>
      <HoloFrame className={cn("oficina-dia h-full", v.rect ? "w-full" : "w-[min(400px,calc(100vw-2rem))]")}>
        <header
          className="flex items-center gap-3 px-4 py-3"
          style={{ borderBottom: `1px solid ${HOLO.soft}` }}
        >
          <span className="oficina-holo-float">
            <AgentAvatar world={world} role={role} size={46} active={working} />
          </span>
          <div className="min-w-0 flex-1">
            <h2
              className="oficina-holo-glow truncate text-[15px] font-semibold"
              style={{ color: HOLO.text }}
            >
              {tr("Chat con")} {role}
            </h2>
            <p className="truncate text-[11px]" style={{ color: HOLO.muted }}>
              {tool ?? tr("su herramienta")}
              {model ? ` · ${model}` : ""}
            </p>
          </div>
          {runId && current && (
            <button
              type="button"
              onClick={() => {
                setChatId(null);
                setError(null);
              }}
              title={tr("Empezar otro chat con este agente")}
              className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] hover:bg-[rgba(47, 111, 237,0.12)]"
              style={{ color: HOLO.text, border: `1px solid ${HOLO.soft}` }}
            >
              <Plus size={12} aria-hidden /> {tr("Nuevo")}
            </button>
          )}
          <button
            type="button"
            onClick={onMinimize}
            aria-label={tr("Minimizar el chat")}
            title={tr("Minimizar")}
            className="rounded p-1 hover:bg-[rgba(47, 111, 237,0.12)]"
            style={{ color: HOLO.text }}
          >
            <Minus size={16} aria-hidden />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr("Cerrar el chat")}
            title={tr("Cerrar")}
            className="rounded p-1 hover:bg-[rgba(47, 111, 237,0.12)]"
            style={{ color: HOLO.text }}
          >
            <X size={16} aria-hidden />
          </button>
        </header>

        <div className="oficina-holo-scroll relative min-h-0 flex-1 overflow-y-auto px-4 py-3">
          {!runId ? (
            <p className="py-8 text-center text-ui" style={{ color: HOLO.muted }}>
              {tr("En la demo no se puede chatear: elegí una sesión de verdad arriba.")}
            </p>
          ) : !current ? (
            <p className="py-8 text-center text-ui" style={{ color: HOLO.muted }}>
              {tr("Escribile a")} {role}{tr(": una indicación, una pregunta o un pedido, y si querés adjuntale archivos. Trabaja con su herramienta en el proyecto de la sesión.")}
            </p>
          ) : !chat ? (
            <p
              className="flex items-center justify-center gap-2 py-8 text-ui"
              style={{ color: HOLO.muted }}
            >
              <Loader2 size={14} className="animate-spin" aria-hidden /> {tr("Abriendo el chat…")}
            </p>
          ) : (
            <ol className="flex flex-col gap-3">
              {chat.messages.map((m, i) => (
                <li
                  key={i}
                  className={cn(
                    "oficina-holo-item flex items-end gap-2",
                    m.from === "persona" ? "justify-end" : "justify-start",
                  )}
                >
                  {/* El robot del agente a la izquierda; vos, a la derecha */}
                  {m.from !== "persona" && <AgentAvatar world={world} role={role} size={36} />}
                  <div
                    className="max-w-[80%] rounded-lg px-3 py-2 text-ui"
                    style={
                      m.from === "persona"
                        ? {
                            background: "rgba(47, 111, 237,0.14)",
                            border: "1px solid rgba(47, 111, 237,0.45)",
                            color: HOLO.text,
                            boxShadow: "0 0 12px rgba(47, 111, 237,.15)",
                          }
                        : {
                            background: "rgba(255,255,255,0.03)",
                            border: `1px solid ${HOLO.soft}`,
                            color: HOLO.text,
                          }
                    }
                  >
                    {m.text &&
                      (m.from === "persona" ? (
                        <p className="whitespace-pre-wrap break-words">
                          {m.text}
                        </p>
                      ) : (
                        <Markdown
                          text={m.text}
                          className="text-ui [&_*]:!text-[#1c2540]"
                        />
                      ))}
                    <MessageAttachments
                      adjuntos={m.adjuntos}
                      className={m.text ? "mt-2" : ""}
                    />
                    <p
                      className="mt-1 text-right text-[10px]"
                      style={{ color: HOLO.muted }}
                    >
                      {/* Solo la hora: quién lo dijo ya lo dice el ícono */}
                      {new Date(m.at).toLocaleTimeString(intlLocale(), {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  {m.from === "persona" && <VosAvatar size={30} />}
                </li>
              ))}
              {(working || awaiting) && (
                // «Está respondiendo»: la burbuja del agente con tres puntitos que rebotan, cuánto lleva y lo que va
                // haciendo su herramienta (lo último, más claro); hasta que informa algo, dos líneas que brillan
                <li className="oficina-holo-item flex items-end gap-2">
                  <AgentAvatar world={world} role={role} size={36} active />
                  <div
                    className="flex w-[62%] flex-col gap-2 rounded-lg px-3 py-2.5"
                    style={{ background: "rgba(255,255,255,0.03)", border: `1px solid ${HOLO.soft}` }}
                    aria-label={tr("{role} está escribiendo", { role })}
                    role="status"
                  >
                    <span className="flex items-center gap-1.5">
                      {[0, 1, 2].map((i) => (
                        <span key={i} className="oficina-chat-dot size-1.5 rounded-full" style={{ background: "#2f6fed", animationDelay: `${i * 0.16}s` }} />
                      ))}
                      <span className="ml-1 text-[10px]" style={{ color: HOLO.muted }}>
                        {doing.length ? tr("Trabajando") : tr("Pensando…")}
                        {waited !== null && waited >= 3 ? ` · ${tr("{n} s", { n: waited })}` : ""}
                      </span>
                    </span>
                    {doing.length ? (
                      <span className="flex flex-col gap-0.5 font-mono text-[11px] leading-snug">
                        {doing.map((x, i) => (
                          <span key={`${x.at}-${i}`} className="oficina-holo-item truncate" style={{ color: i === doing.length - 1 ? "#33466e" : "rgba(72, 88, 120,0.4)" }}>
                            {i === doing.length - 1 ? "› " : "  "}
                            {x.text}
                          </span>
                        ))}
                      </span>
                    ) : (
                      <>
                        <span className="oficina-chat-skeleton h-2 w-full rounded-full" />
                        <span className="oficina-chat-skeleton h-2 w-2/3 rounded-full" />
                      </>
                    )}
                  </div>
                  <style>{`@keyframes oficina-chat-dot { 0%, 60%, 100% { transform: translateY(0); opacity: .45; } 30% { transform: translateY(-4px); opacity: 1; } }
  .oficina-chat-dot { animation: oficina-chat-dot 1.1s ease-in-out infinite; box-shadow: 0 0 6px rgba(124,243,255,.8); }
  @keyframes oficina-chat-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
  .oficina-chat-skeleton { background: linear-gradient(90deg, rgba(47, 111, 237,0.08) 0%, rgba(124,243,255,0.35) 50%, rgba(47, 111, 237,0.08) 100%); background-size: 200% 100%; animation: oficina-chat-shimmer 1.6s linear infinite; }
  @media (prefers-reduced-motion: reduce) { .oficina-chat-dot, .oficina-chat-skeleton { animation: none; } }`}</style>
                </li>
              )}
              {failed && (
                <li
                  className="flex flex-wrap items-center gap-2 rounded-md p-2 text-meta"
                  style={{ border: "1px solid #d64545", color: "#b3261e" }}
                >
                  {chat.error ?? tr("El agente se cortó antes de responder.")}
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await retryChat(runId, chat.id);
                        await qc.invalidateQueries({
                          queryKey: ["oficina", "chat", runId],
                        });
                      } catch (err) {
                        setError(
                          err instanceof Error
                            ? err.message
                            : tr("No se pudo reintentar"),
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded px-2 py-0.5 hover:bg-[rgba(255,122,122,0.15)]"
                    style={{ border: "1px solid #d64545" }}
                  >
                    <RotateCcw size={12} aria-hidden /> {tr("Reintentar")}
                  </button>
                </li>
              )}
            </ol>
          )}
          <div ref={bottom} />
        </div>

        {/* Para escribir: también se pueden arrastrar archivos o pegar una captura (Ctrl+V) */}
        <AttachDropZone state={att} className="flex flex-col gap-2 px-4 py-3">
          <form
            className="flex flex-col gap-2"
            style={{ borderTop: `1px solid ${HOLO.soft}`, paddingTop: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            {occupied ? (
              // Ocupado: su robot trabajando, en qué está y una barra de luz que va y viene. `key` reinicia el
              // temblor cada vez que intentás mandar
              <div
                key={shake}
                role="status"
                className={cn("oficina-chat-ocupado relative flex items-center gap-2.5 overflow-hidden rounded-md px-2.5 py-2", shake > 0 && "oficina-chat-temblor")}
                style={{ background: "rgba(183, 121, 31,0.08)", border: "1px solid rgba(183, 121, 31,0.55)", color: "#8a5a0b" }}
              >
                <span className="oficina-holo-float shrink-0">
                  <AgentAvatar world={world} role={role} size={34} active />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-semibold">{tr("{role} está ocupado", { role })}</span>
                  <span className="block text-[11px] leading-snug" style={{ color: "rgba(255,233,168,0.8)" }}>
                    {occupied.task
                      ? tr("Está trabajando en {task}. Te atiende apenas termine.", { task: occupied.task })
                      : tr("Está trabajando en la sesión. Te atiende apenas termine.")}
                  </span>
                </span>
                <span className="oficina-chat-barra absolute inset-x-0 bottom-0 h-[2px]" aria-hidden />
                <style>{`@keyframes oficina-chat-barra { from { background-position: 200% 0; } to { background-position: -200% 0; } }
.oficina-chat-barra { background: linear-gradient(90deg, rgba(183, 121, 31,0) 0%, rgba(183, 121, 31,0.95) 50%, rgba(183, 121, 31,0) 100%); background-size: 200% 100%; animation: oficina-chat-barra 1.8s linear infinite; }
@keyframes oficina-chat-temblor { 0%, 100% { transform: translateX(0); } 20%, 60% { transform: translateX(-4px); } 40%, 80% { transform: translateX(4px); } }
.oficina-chat-temblor { animation: oficina-chat-temblor .35s ease-in-out; }
@media (prefers-reduced-motion: reduce) { .oficina-chat-barra, .oficina-chat-temblor { animation: none; } }`}</style>
              </div>
            ) : freed ? (
              <p role="status" className="rounded-md px-2.5 py-1.5 text-[11px]" style={{ background: "rgba(22, 163, 74,0.1)", border: "1px solid rgba(22, 163, 74,0.5)", color: "#166534" }}>
                {tr("{role} ya está libre: podés escribirle.", { role })}
              </p>
            ) : null}
            {rapidos.length > 0 && (
              // Pedidos rápidos: un toque y se manda (se van cuando empezás a escribir)
              <div className="flex flex-wrap gap-1.5" aria-label={tr("Pedidos rápidos")}>
                {rapidos.map((r) => (
                  <button
                    key={r.label}
                    type="button"
                    onClick={() => void send(r.text)}
                    title={r.text}
                    className="oficina-holo-item rounded-full px-2.5 py-1 text-[11px] hover:bg-[rgba(47, 111, 237,0.16)]"
                    style={{ color: HOLO.text, border: `1px solid ${HOLO.soft}`, background: "rgba(47, 111, 237,0.05)" }}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            )}
            <AttachmentTray state={att} />
            {(error || att.uploading || att.failed) && (
              <p
                className="text-meta"
                style={{ color: error || att.failed ? "#d64545" : HOLO.muted }}
              >
                {error ??
                  (att.uploading
                    ? tr("Subiendo archivos…")
                    : tr("Un archivo no se pudo subir: quitalo para enviar."))}
              </p>
            )}
            <div className="flex items-end gap-2">
              <AttachButton state={att} disabled={!runId || working} />
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                onPaste={(e) => {
                  if (e.clipboardData.files.length) {
                    e.preventDefault();
                    att.add(e.clipboardData.files);
                  }
                }}
                onKeyDown={(e) => {
                  // Enter manda; Shift+Enter, otra línea
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                disabled={!runId || sending || working}
                rows={2}
                placeholder={
                  !runId
                    ? tr("Solo en una sesión de verdad")
                    : working
                      ? tr("{role} está trabajando…", { role })
                      : occupied
                        ? tr("Dejá escrito tu mensaje: lo mandás cuando {role} termine", { role })
                        : tr("Escribile a {role}…", { role })
                }
                className="oficina-holo-scroll min-h-[44px] flex-1 resize-none rounded-md bg-transparent px-3 py-2 text-ui outline-none placeholder:text-[rgba(72, 88, 120,0.45)] focus:shadow-[0_0_14px_rgba(47, 111, 237,.3)] disabled:opacity-50"
                style={{ color: HOLO.text, border: `1px solid ${HOLO.line}` }}
              />
              <button
                type="submit"
                disabled={!canSend && !(occupied && (text.trim() || att.ids.length))}
                aria-label={occupied ? tr("{role} está ocupado", { role }) : tr("Mandar")}
                title={occupied ? tr("{role} está ocupado", { role }) : undefined}
                className="inline-flex size-10 items-center justify-center rounded-md disabled:opacity-40"
                style={{
                  background: "rgba(47, 111, 237,0.2)",
                  border: `1px solid ${HOLO.line}`,
                  color: HOLO.text,
                  boxShadow: "0 0 14px rgba(47, 111, 237,.3)",
                }}
              >
                {sending ? (
                  <Loader2 size={16} className="animate-spin" aria-hidden />
                ) : (
                  <Send size={16} aria-hidden />
                )}
              </button>
            </div>
          </form>
        </AttachDropZone>
      </HoloFrame>
      <Agarre />
      <Esquina onPointerDown={v.resize} />
    </div>
  );
}

/**
 * Lo que respondió un agente, en un globo sobre su robot (con su chat minimizado): cómo empieza la respuesta y «Ver
 * completo», que despliega el chat. Sigue al robot cuadro a cuadro, como su terminal; si no está en la oficina, queda
 * abajo, al medio.
 */
function GloboRespuesta({
  world,
  role,
  stage,
  text,
  onOpen,
  onDismiss,
}: {
  world: OfficeWorld;
  role: string;
  stage: React.RefObject<HTMLDivElement | null>;
  text: string;
  onOpen: () => void;
  onDismiss: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const frame = () => {
      const el = stage.current;
      const b = box.current;
      const parent = b?.offsetParent;
      if (el && b && parent) {
        const s = el.getBoundingClientRect();
        const p = parent.getBoundingClientRect();
        const a = world.actors.find((x) => x.key === role && !x.away) ?? world.actors.find((x) => x.role === role && !x.away);
        const head = a ? actorScreen(world, a.key, s.width, s.height) : null;
        const w = b.offsetWidth;
        const h = b.offsetHeight;
        // Arriba de su cabeza (y de su globito del juego), sin salirse de la escena
        const x = Math.max(8, Math.min(s.width - w - 8, (head?.x ?? s.width / 2) - w / 2));
        const y = Math.max(8, Math.min(s.height - h - 8, (head ? head.y - 46 : s.height - 70) - h));
        b.style.transform = `translate(${Math.round(x + s.left - p.left)}px, ${Math.round(y + s.top - p.top)}px)`;
        b.style.visibility = "visible";
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [world, role, stage]);
  return (
    <div ref={box} className="pointer-events-auto absolute top-0 left-0 z-20 w-[min(300px,calc(100vw-2rem))]" style={{ visibility: "hidden" }}>
      <div
        role="status"
        className="oficina-chat-globo relative rounded-lg px-3 py-2.5"
        style={{ color: HOLO.text, background: "rgba(255, 255, 255, 0.95)", border: "1px solid #16a34a", boxShadow: "0 0 18px rgba(22, 163, 74,.45), inset 0 0 24px rgba(22, 163, 74,.06)" }}
      >
        <style>{`@keyframes oficina-chat-globo { from { opacity: 0; transform: translateY(8px) scale(.94); } to { opacity: 1; transform: none; } }
.oficina-chat-globo { animation: oficina-chat-globo .22s cubic-bezier(.2,.8,.2,1) both; transform-origin: 50% 100%; }
@media (prefers-reduced-motion: reduce) { .oficina-chat-globo { animation: none; } }`}</style>
        <div className="mb-1 flex items-center gap-2">
          <AgentAvatar world={world} role={role} size={22} />
          <span className="min-w-0 flex-1 truncate text-[11px] font-semibold" style={{ color: "#166534" }}>
            {tr("{role} te respondió", { role })}
          </span>
          <button type="button" onClick={onDismiss} aria-label={tr("Cerrar")} title={tr("Cerrar")} className="rounded p-0.5 hover:bg-[rgba(22, 163, 74,0.15)]" style={{ color: HOLO.text }}>
            <X size={12} aria-hidden />
          </button>
        </div>
        <p className="line-clamp-4 break-words text-[12px] leading-snug">{text}</p>
        <button
          type="button"
          onClick={onOpen}
          className="mt-2 inline-flex h-6 items-center rounded px-2 text-[11px] font-medium hover:bg-[rgba(22, 163, 74,0.2)]"
          style={{ border: "1px solid rgba(22, 163, 74,0.6)", color: "#166534" }}
        >
          {tr("Ver completo")}
        </button>
        {/* La colita, hacia el robot */}
        <span aria-hidden className="absolute -bottom-[6px] left-1/2 size-[10px] -translate-x-1/2 rotate-45" style={{ background: "rgba(255, 255, 255, 0.95)", borderRight: "1px solid #16a34a", borderBottom: "1px solid #16a34a" }} />
      </div>
    </div>
  );
}
