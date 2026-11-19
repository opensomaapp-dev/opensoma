import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Prose, T, tap } from '@/components/ui';
import { AttachMenu, AttachTray, MessageAttachments } from '@/components/attachments';
import { useAttachments, type Adjunto } from '@/lib/attachments';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import { chatExcerpt, tidyActivity } from './game/engine';
import { HOLO, HoloText, RobotImg } from './holo';
import type { Avatars } from './types';

/*
 * Chat con un agente de la sesión, holográfico (el mismo del panel): al costado de la escena, con archivos adjuntos.
 * Es el chat de la pantalla de la sesión (`/api/runs/<id>/chat`), así la conversación queda guardada ahí. Se puede
 * tener uno por agente: el desplegado al costado y los demás minimizados como pastillas, que avisan cuando el agente
 * responde. Mientras responde, el robot va a su puesto a trabajar (`onBusy`).
 */

type ChatSummary = { id: string; role: string; status: string; createdAt: string };
type ChatMessage = { from: 'persona' | 'agente'; text: string; at: string; adjuntos?: Adjunto[] };
type ChatDetail = {
  id: string;
  role: string;
  status: 'lista' | 'pendiente' | 'trabajando' | 'fallo';
  error?: string | null;
  stale: boolean;
  messages: ChatMessage[];
  activity: { at: string; turn: number; type: string; text: string }[];
};

/** Lo que más se le pide a un agente (los mismos del panel): el botón y el mensaje que le llega. */
const RAPIDOS = [
  { label: '¿En qué andás?', text: 'Contame en pocas líneas en qué estás y qué te falta.' },
  { label: 'Resumime lo último', text: 'Resumime en pocas líneas lo último que hiciste en esta sesión.' },
  { label: 'Explicame el cambio', text: 'Explicame, simple y corto, qué cambiaste y por qué.' },
  { label: '¿Algún problema?', text: '¿Encontraste algún problema o algo que yo tenga que decidir? Contestá corto.' },
];

export function ChatAgente({
  runId,
  role,
  tool,
  model,
  avatars,
  minimized,
  onMinimize,
  onRestore,
  onClose,
  onBusy,
  onDoing,
  occupied: occupiedNow,
}: {
  runId: string;
  role: string;
  tool: string | null;
  model: string | null;
  avatars: Avatars;
  minimized: boolean;
  onMinimize: () => void;
  onRestore: () => void;
  onClose: () => void;
  /** Avisa cuando el agente empieza o termina de responder; al terminar, con lo que respondió (su robot lo dice). */
  onBusy: (busy: boolean, answer?: string | null) => void;
  /** Lo que va haciendo para responder (en la oficina, su robot lo dice). */
  onDoing?: (text: string) => void;
  /** El agente está con un paso de la sesión (y en qué tarea): no se le puede escribir hasta que termine. */
  occupied: { task: string | null } | null;
}) {
  const { api } = useSession();
  const att = useAttachments(api);
  const base = `/api/runs/${encodeURIComponent(runId)}/chat`;
  // El chat abierto: el último con este rol, o uno nuevo (`null`) si se pidió empezar otro
  const [chatId, setChatId] = useState<string | null | undefined>(undefined);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = usePoll(() => api<{ items: ChatSummary[] }>('GET', base), 30_000);
  const lastOfRole = list.data?.items.filter((c) => c.role === role).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.id ?? null;
  const current = chatId === undefined ? lastOfRole : chatId;
  // Se lee seguido también minimizado: así avisa cuando el agente responde
  const detail = usePoll(async () => (current ? api<ChatDetail>('GET', `${base}/${current}`) : null), 3000);
  const reloadDetail = detail.reload;
  useEffect(() => {
    if (current) void reloadDetail();
  }, [current, reloadDetail]);
  const chat = detail.data && detail.data.id === current ? detail.data : null;
  const working = chat?.status === 'trabajando' && !chat.stale;
  const failed = Boolean(chat && (chat.status === 'fallo' || chat.stale));
  // Espera la respuesta desde que mandaste el mensaje (el chat queda «pendiente» unos segundos antes de «trabajando»)
  const awaiting = Boolean(chat && !failed && chat.messages.at(-1)?.from === 'persona');
  const busy = sending || working || awaiting;

  const onBusyRef = useRef(onBusy);
  useEffect(() => {
    onBusyRef.current = onBusy;
  });
  const lastMsg = chat?.messages.at(-1);
  const answerRef = useRef<string | null>(null);
  useEffect(() => {
    answerRef.current = lastMsg?.from === 'agente' ? lastMsg.text : null;
  });
  useEffect(() => {
    onBusyRef.current(busy, busy ? null : answerRef.current);
  }, [busy]);
  useEffect(() => () => onBusyRef.current(false), []);

  // Ocupado con un paso de la sesión (no por este chat): no se manda nada hasta que termine. Su herramienta correría
  // dos veces a la vez sobre los mismos archivos; el servidor también lo rechaza.
  const occupied = busy ? null : occupiedNow;
  const wasOccupied = useRef(false);
  const [freed, setFreed] = useState(false);
  useEffect(() => {
    if (wasOccupied.current && !occupied && !busy) setFreed(true);
    wasOccupied.current = Boolean(occupied);
  }, [occupied, busy]);
  useEffect(() => {
    if (!freed) return;
    const to = setTimeout(() => setFreed(false), 6000);
    return () => clearTimeout(to);
  }, [freed]);
  // El aviso late despacio mientras está ocupado
  const pulse = useSharedValue(0.55);
  useEffect(() => {
    pulse.set(withRepeat(withSequence(withTiming(1, { duration: 700 }), withTiming(0.55, { duration: 700 })), -1));
  }, [pulse]);
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  // Respuestas sin ver: las del agente que llegaron mientras estaba minimizado
  const answers = chat?.messages.filter((m) => m.from === 'agente').length ?? 0;
  const [seen, setSeen] = useState(answers);
  if (!minimized && seen !== answers) setSeen(answers);
  const unread = minimized && answers > seen;
  // El globo con la última respuesta sin ver (hasta que lo cerrás, lo abrís o pasa un rato)
  const [hidden, setHidden] = useState(0);
  const globo = unread && hidden !== answers && lastMsg?.from === 'agente' ? chatExcerpt(lastMsg.text, 200) : '';
  useEffect(() => {
    if (!globo) return;
    const to = setTimeout(() => setHidden(answers), 25_000);
    return () => clearTimeout(to);
  }, [globo, answers]);

  const scroll = useRef<ScrollView>(null);
  const count = (chat?.messages.length ?? 0) + (busy ? 1 : 0);
  useEffect(() => {
    if (minimized) return;
    const t = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 120);
    return () => clearTimeout(t);
  }, [count, current, minimized]);

  // Lo que va haciendo para este mensaje (lo que informa su herramienta, prolijo) y cuánto lleva: la espera se ve
  const lastMessage = chat?.messages.at(-1);
  const askedIso = lastMessage?.from === 'persona' ? lastMessage.at : null;
  const doing =
    busy && askedIso
      ? (chat?.activity ?? [])
          .filter((x) => x.type === 'actividad' && x.at >= askedIso)
          .map((x) => tidyActivity(x.text))
          .filter((x): x is string => Boolean(x))
          .slice(-2)
      : [];
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!busy) return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [busy]);
  const waited = busy && askedIso ? Math.max(0, Math.round((now - new Date(askedIso).getTime()) / 1000)) : null;
  const doingNow = doing.at(-1) ?? null;
  const onDoingRef = useRef(onDoing);
  useEffect(() => {
    onDoingRef.current = onDoing;
  });
  useEffect(() => {
    if (doingNow) onDoingRef.current?.(doingNow);
  }, [doingNow]);

  const canSend = Boolean((text.trim() || att.ids.length) && !sending && !working && !occupied && !att.uploading && !att.failed);
  const rapidos = !busy && !occupied && !text.trim() && !att.ids.length ? RAPIDOS : [];
  /** Manda lo escrito, o un pedido rápido (`preset`). */
  async function send(preset?: string) {
    if (preset ? sending || working || occupied : !canSend) return;
    const body = preset ?? text.trim();
    const files = preset ? [] : att.ids;
    setSending(true);
    setError(null);
    try {
      if (current) await api('POST', `${base}/${current}`, { action: 'send', text: body, adjuntos: files });
      else {
        const { id } = await api<{ id: string }>('POST', base, { role, text: body, adjuntos: files });
        setChatId(id);
        list.reload();
      }
      if (!preset) {
        setText('');
        att.clear();
      }
      tap('success');
      detail.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo mandar el mensaje');
    } finally {
      setSending(false);
    }
  }

  if (minimized) {
    // Una pastilla con su robot (late si el agente respondió y no lo viste) y una ✕ para cerrar el chat
    return (
      <View style={{ position: 'relative' }}>
        {globo ? (
          // Lo que respondió, arriba de su pastilla: cómo empieza y «Ver completo» (despliega el chat)
          <View
            accessibilityRole="alert"
            style={{ position: 'absolute', bottom: 44, left: 0, width: 250, borderRadius: 10, borderWidth: 1, borderColor: '#5ef2a0', backgroundColor: 'rgba(4,10,16,0.96)', paddingHorizontal: 10, paddingVertical: 8, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <RobotImg avatars={avatars} role={role} size={20} />
              <T style={{ color: '#b9ffd8', fontSize: 11, fontWeight: '700', flex: 1 }} numberOfLines={1}>
                {role} te respondió
              </T>
              <Pressable onPress={() => setHidden(answers)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Cerrar">
                <Ionicons name="close" size={14} color={HOLO.text} />
              </Pressable>
            </View>
            <T style={{ color: HOLO.text, fontSize: 12, lineHeight: 16 }} numberOfLines={4}>
              {globo}
            </T>
            <Pressable
              onPress={onRestore}
              accessibilityRole="button"
              style={({ pressed }) => ({ alignSelf: 'flex-start', borderRadius: 6, borderWidth: 1, borderColor: 'rgba(94,242,160,0.6)', backgroundColor: pressed ? 'rgba(94,242,160,0.2)' : 'transparent', paddingHorizontal: 9, paddingVertical: 4 })}>
              <T style={{ color: '#b9ffd8', fontSize: 11, fontWeight: '600' }}>Ver completo</T>
            </Pressable>
          </View>
        ) : null}
        <Pressable
          onPress={onRestore}
          accessibilityRole="button"
          accessibilityLabel={unread ? `${role} te respondió` : `Abrir el chat con ${role}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 99, paddingVertical: 3, paddingLeft: 3, paddingRight: 12, backgroundColor: 'rgba(4,10,16,0.92)', borderWidth: 1, borderColor: unread ? '#f6c945' : failed ? '#ff7a7a' : HOLO.line }}>
          {unread ? <Glow /> : null}
          <RobotImg avatars={avatars} role={role} size={30} active={working} />
          <T style={{ color: HOLO.text, fontSize: 12, fontWeight: '700', maxWidth: 110 }} numberOfLines={1}>
            {role}
          </T>
          {unread ? (
            <T style={{ backgroundColor: '#f6c945', color: '#1a1406', fontSize: 10, fontWeight: '800', borderRadius: 99, paddingHorizontal: 6, overflow: 'hidden' }}>{answers - seen === 1 ? 'respondió' : `${answers - seen} nuevas`}</T>
          ) : working ? (
            <ActivityIndicator size="small" color="#7cc4ff" />
          ) : failed ? (
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#ff7a7a' }} />
          ) : null}
        </Pressable>
        {/* En el celular no hay «pasar el mouse»: la ✕ siempre está, chiquita en la esquina */}
        <Pressable
          onPress={onClose}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Cerrar el chat con ${role}`}
          style={{ position: 'absolute', top: -7, right: -7, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0a1218', borderWidth: 1, borderColor: HOLO.line }}>
          <Ionicons name="close" size={11} color={HOLO.text} />
        </Pressable>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ width: 360, maxWidth: '45%', height: '100%' }}>
      <View style={{ flex: 1, overflow: 'hidden', borderRadius: 14, borderWidth: 1, borderColor: HOLO.line, backgroundColor: HOLO.glass, shadowColor: HOLO.cyan, shadowOpacity: 0.4, shadowRadius: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: HOLO.soft }}>
          <RobotImg avatars={avatars} role={role} size={40} active={working} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <HoloText style={{ fontSize: 15, fontWeight: '800' }} numberOfLines={1}>
              Chat con {role}
            </HoloText>
            <T style={{ color: HOLO.muted, fontSize: 11 }} numberOfLines={1}>
              {tool ?? 'su herramienta'}
              {model ? ` · ${model}` : ''}
            </T>
          </View>
          {current ? (
            <Pressable
              onPress={() => {
                setChatId(null);
                setError(null);
              }}
              accessibilityRole="button"
              accessibilityLabel="Empezar otro chat con este agente"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 3, borderWidth: 1, borderColor: HOLO.soft, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4 }}>
              <Ionicons name="add" size={13} color={HOLO.text} />
              <T style={{ color: HOLO.text, fontSize: 11 }}>Nuevo</T>
            </Pressable>
          ) : null}
          <Pressable onPress={onMinimize} hitSlop={8} accessibilityRole="button" accessibilityLabel="Minimizar el chat" style={{ padding: 4 }}>
            <Ionicons name="remove" size={18} color={HOLO.text} />
          </Pressable>
          <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cerrar el chat" style={{ padding: 4 }}>
            <Ionicons name="close" size={18} color={HOLO.text} />
          </Pressable>
        </View>

        <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 10 }} keyboardShouldPersistTaps="handled">
          {!current ? (
            <T style={{ color: HOLO.muted, textAlign: 'center', paddingVertical: 24 }}>Escribile a {role}: una indicación, una pregunta o un pedido, y si querés adjuntale archivos. Trabaja con su herramienta en el proyecto de la sesión.</T>
          ) : !chat ? (
            <View style={{ alignItems: 'center', paddingVertical: 24 }}>
              <ActivityIndicator color={HOLO.muted} />
            </View>
          ) : (
            <>
              {chat.messages.map((m, i) => (
                // El robot del agente a la izquierda; vos, a la derecha (solo la hora abajo: quién lo dijo ya lo dice el ícono)
                <View key={i} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, justifyContent: m.from === 'persona' ? 'flex-end' : 'flex-start' }}>
                  {m.from !== 'persona' ? <RobotImg avatars={avatars} role={role} size={32} /> : null}
                  <View
                    style={[
                      { maxWidth: '80%', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, borderWidth: 1 },
                      m.from === 'persona' ? { backgroundColor: 'rgba(110,160,255,0.14)', borderColor: 'rgba(110,160,255,0.45)' } : { backgroundColor: 'rgba(255,255,255,0.03)', borderColor: HOLO.soft },
                    ]}>
                    {m.text ? m.from === 'persona' ? <T style={{ color: HOLO.text }}>{m.text}</T> : <Prose text={m.text} /> : null}
                    <MessageAttachments api={api} adjuntos={m.adjuntos} />
                    <T style={{ color: HOLO.muted, fontSize: 10, textAlign: 'right', marginTop: 3 }}>{new Date(m.at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</T>
                  </View>
                  {m.from === 'persona' ? <RobotImg avatars={avatars} role="vos" size={28} /> : null}
                </View>
              ))}
              {busy ? (
                // «Está respondiendo»: tres puntitos que rebotan, cuánto lleva y lo que va haciendo su herramienta; hasta
                // que informa algo, dos líneas que brillan
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }} accessibilityRole="text" accessibilityLabel={`${role} está escribiendo`}>
                  <RobotImg avatars={avatars} role={role} size={32} active />
                  <View style={{ width: '62%', gap: 7, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 9, borderWidth: 1, borderColor: HOLO.soft, backgroundColor: 'rgba(255,255,255,0.03)' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                      {[0, 1, 2].map((i) => (
                        <Dot key={i} delay={i * 160} />
                      ))}
                      <T style={{ color: HOLO.muted, fontSize: 10, marginLeft: 3 }}>
                        {doing.length ? 'Trabajando' : 'Pensando…'}
                        {waited !== null && waited >= 3 ? ` · ${waited} s` : ''}
                      </T>
                    </View>
                    {doing.length ? (
                      doing.map((line, i) => (
                        <T key={`${i}-${line}`} style={{ color: i === doing.length - 1 ? '#cfdcff' : 'rgba(178,192,226,0.4)', fontSize: 11 }} numberOfLines={1}>
                          {i === doing.length - 1 ? '› ' : '  '}
                          {line}
                        </T>
                      ))
                    ) : (
                      <>
                        <Shimmer width="100%" />
                        <Shimmer width="66%" />
                      </>
                    )}
                  </View>
                </View>
              ) : null}
              {failed ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#ff7a7a', borderRadius: 8, padding: 8 }}>
                  <T style={{ color: '#ffd0d0', flex: 1 }}>{chat.error ?? 'El agente se cortó antes de responder.'}</T>
                  <Pressable
                    onPress={async () => {
                      try {
                        await api('POST', `${base}/${chat.id}`, { action: 'retry' });
                        detail.reload();
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'No se pudo reintentar');
                      }
                    }}
                    accessibilityRole="button"
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: '#ff7a7a', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4 }}>
                    <Ionicons name="refresh" size={12} color="#ffd0d0" />
                    <T style={{ color: '#ffd0d0', fontSize: 12 }}>Reintentar</T>
                  </Pressable>
                </View>
              ) : null}
            </>
          )}
        </ScrollView>

        <View style={{ borderTopWidth: 1, borderTopColor: HOLO.soft, padding: 8, gap: 6 }}>
          {occupied ? (
            <Animated.View
              accessibilityRole="alert"
              style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: 'rgba(246,201,69,0.7)', backgroundColor: 'rgba(246,201,69,0.1)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 }, pulseStyle]}>
              <RobotImg avatars={avatars} role={role} size={30} active />
              <View style={{ flex: 1 }}>
                <T style={{ color: '#ffe9a8', fontSize: 12, fontWeight: '600' }}>{role} está ocupado</T>
                <T style={{ color: 'rgba(255,233,168,0.85)', fontSize: 11 }}>
                  {occupied.task ? `Está trabajando en ${occupied.task}. Te atiende apenas termine.` : 'Está trabajando en la sesión. Te atiende apenas termine.'}
                </T>
              </View>
            </Animated.View>
          ) : freed ? (
            <View style={{ borderWidth: 1, borderColor: 'rgba(94,242,160,0.6)', backgroundColor: 'rgba(94,242,160,0.1)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 }}>
              <T style={{ color: '#b9ffd8', fontSize: 11 }}>{role} ya está libre: podés escribirle.</T>
            </View>
          ) : null}
          {rapidos.length ? (
            // Pedidos rápidos: un toque y se manda (se van cuando empezás a escribir)
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6 }}>
              {rapidos.map((r) => (
                <Pressable
                  key={r.label}
                  onPress={() => void send(r.text)}
                  accessibilityRole="button"
                  accessibilityLabel={r.label}
                  style={({ pressed }) => ({ borderRadius: 99, borderWidth: 1, borderColor: HOLO.soft, backgroundColor: pressed ? 'rgba(110,160,255,0.2)' : 'rgba(110,160,255,0.05)', paddingHorizontal: 10, paddingVertical: 5 })}>
                  <T style={{ color: HOLO.text, fontSize: 11 }}>{r.label}</T>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
          <AttachTray state={att} />
          {error || att.uploading || att.failed ? (
            <T style={{ color: error || att.failed ? '#ff9a9a' : HOLO.muted, fontSize: 12 }}>{error ?? (att.uploading ? 'Subiendo archivos…' : 'Un archivo no se pudo subir: quitalo para enviar.')}</T>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, borderRadius: 12, borderWidth: 1, borderColor: HOLO.soft, backgroundColor: 'rgba(110,160,255,0.04)', paddingLeft: 2, paddingRight: 4, paddingVertical: 2 }}>
            <AttachMenu state={att} disabled={working} />
            <TextInput
              value={text}
              onChangeText={setText}
              editable={!sending && !working}
              multiline
              placeholder={working ? `${role} está respondiendo…` : occupied ? `Dejá escrito tu mensaje: lo mandás cuando ${role} termine` : `Escribile a ${role}…`}
              placeholderTextColor={HOLO.muted}
              selectionColor={HOLO.cyan}
              style={{ flex: 1, color: HOLO.text, fontSize: 14, maxHeight: 90, paddingVertical: 8 }}
            />
            <Pressable
              onPress={() => void send()}
              disabled={!canSend}
              accessibilityRole="button"
              accessibilityLabel="Enviar"
              style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 2, backgroundColor: canSend ? 'rgba(110,160,255,0.3)' : 'transparent', borderWidth: 1, borderColor: canSend ? HOLO.line : HOLO.soft }}>
              {sending ? <ActivityIndicator size="small" color={HOLO.text} /> : <Ionicons name="arrow-up" size={18} color={canSend ? HOLO.text : HOLO.muted} />}
            </Pressable>
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

/** Un puntito del «está escribiendo»: sube y baja. */
function Dot({ delay }: { delay: number }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.set(withDelay(delay, withRepeat(withSequence(withTiming(-4, { duration: 280 }), withTiming(0, { duration: 280 })), -1)));
  }, [delay, y]);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={[{ width: 6, height: 6, borderRadius: 3, backgroundColor: '#a9c4ff', shadowColor: '#a9c4ff', shadowOpacity: 0.9, shadowRadius: 4 }, anim]} />;
}

/** Una línea de «esqueleto» que brilla (el agente está pensando la respuesta). */
function Shimmer({ width }: { width: `${number}%` }) {
  const o = useSharedValue(0.35);
  useEffect(() => {
    o.set(withRepeat(withSequence(withTiming(0.9, { duration: 800 }), withTiming(0.35, { duration: 800 })), -1));
  }, [o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ width, height: 7, borderRadius: 4, backgroundColor: 'rgba(124,243,255,0.35)' }, anim]} />;
}

/** El brillo amarillo que late alrededor de la pastilla cuando el agente respondió. */
function Glow() {
  const o = useSharedValue(0.2);
  useEffect(() => {
    o.set(withRepeat(withSequence(withTiming(0.9, { duration: 600 }), withTiming(0.2, { duration: 600 })), -1));
  }, [o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', inset: -4, borderRadius: 99, borderWidth: 2, borderColor: '#f6c945' }, anim]} />;
}
