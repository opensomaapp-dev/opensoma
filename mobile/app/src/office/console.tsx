import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T } from '@/components/ui';
import { describe } from '@/components/events';
import type { RunEvent } from '@/lib/types';
import { HOLO } from './holo';

/*
 * La consola holográfica de la Oficina en el celular (la del panel es `Console.tsx`): un vidrio transparente a la
 * izquierda de la escena con la **actividad** de la sesión (la misma que en la pantalla de la sesión, `describe`), las
 * **consultas entre agentes** (pregunta y respuesta) y las **devoluciones**. Solo lee; se minimiza a una pastilla.
 */

type Tab = 'actividad' | 'consultas' | 'devoluciones';
const s = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const clock = (v: unknown) => {
  const d = new Date(s(v));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
};
const TONE = { accent: '#7cc4ff', warn: '#f6c945', ok: '#4ade80', danger: '#ff7a7a', neutral: HOLO.muted } as const;

/** Los eventos de la sesión, leídos de a poco (solo lo nuevo en cada vuelta, por el puente). Otra sesión: la pantalla
 * monta la consola de nuevo (`key`), así arranca vacía. */
function useRunEvents(runId: string, read: (since: number) => Promise<{ events: RunEvent[]; next: number }>) {
  const [events, setEvents] = useState<RunEvent[]>([]);
  const live = useRef(read);
  useEffect(() => {
    live.current = read;
  });
  useEffect(() => {
    let since = 0;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const poll = async () => {
      try {
        const r = await live.current(since);
        if (stop) return;
        since = r.next;
        if (r.events.length) setEvents((p) => [...p, ...r.events]);
      } catch {
        // Un corte del puente: se reintenta en la próxima vuelta
      }
      if (!stop) timer = setTimeout(poll, 4000);
    };
    void poll();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [runId]);
  return events;
}

/** Pares pregunta → respuesta (la respuesta es la siguiente de quien fue consultado a quien preguntó). */
function pairs(events: RunEvent[]) {
  return events
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.type === 'question')
    .map(({ e: q, i }) => ({
      q,
      a: events.slice(i + 1).find((x) => x.type === 'answer' && x.from === q.to && x.to === q.from && (x.task ?? null) === (q.task ?? null)) ?? null,
    }));
}

const WHEN: Record<string, string> = { changes_requested: 'pidió cambios', conflicto: 'conflicto al integrar', tests_fallan: 'los tests fallan' };

export function Consola({
  runId,
  read,
  open,
  onOpenChange,
  top,
  left,
  bottom,
}: {
  runId: string;
  read: (since: number) => Promise<{ events: RunEvent[]; next: number }>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  top: number;
  left: number;
  bottom: number;
}) {
  const events = useRunEvents(runId, read);
  const [tab, setTab] = useState<Tab>('actividad');
  const qs = pairs(events);
  const returns = events.filter((e) => e.type === 'handoff');

  if (!open)
    return (
      <Pressable onPress={() => onOpenChange(true)} accessibilityRole="button" accessibilityLabel="Abrir la consola" style={[styles.pill, { top, left }]}>
        <Ionicons name="terminal" size={13} color={HOLO.cyan} />
        <T style={{ color: HOLO.text, fontSize: 12, fontWeight: '700' }}>Consola</T>
        {qs.length + returns.length ? <T style={{ color: HOLO.muted, fontSize: 11 }}>· {qs.length} consultas · {returns.length} devoluciones</T> : null}
      </Pressable>
    );

  const lines = events
    .map((e) => ({ e, l: describe(e) }))
    .filter((x) => x.l)
    .reverse()
    .slice(0, 200);
  const tabs: { id: Tab; label: string; n?: number }[] = [
    { id: 'actividad', label: 'Actividad' },
    { id: 'consultas', label: 'Consultas', n: qs.length },
    { id: 'devoluciones', label: 'Devoluciones', n: returns.length },
  ];

  return (
    <View style={[styles.box, { top, left, bottom }]} accessibilityLabel="Consola de la sesión">
      <View style={styles.tabs}>
        <Ionicons name="terminal" size={13} color={HOLO.cyan} style={{ marginHorizontal: 4 }} />
        {tabs.map((t) => (
          <Pressable key={t.id} onPress={() => setTab(t.id)} accessibilityRole="tab" accessibilityState={{ selected: tab === t.id }} style={[styles.tab, tab === t.id && styles.tabOn]}>
            <T style={{ color: tab === t.id ? HOLO.text : HOLO.muted, fontSize: 11, fontWeight: tab === t.id ? '700' : '500' }}>
              {t.label}
              {t.n ? ` ${t.n}` : ''}
            </T>
          </Pressable>
        ))}
        <Pressable onPress={() => onOpenChange(false)} accessibilityRole="button" accessibilityLabel="Minimizar la consola" hitSlop={8} style={{ marginLeft: 'auto', padding: 4 }}>
          <Ionicons name="remove" size={16} color={HOLO.text} />
        </Pressable>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 8, gap: 6 }}>
        {tab === 'actividad' ? (
          lines.length ? (
            lines.map(({ e, l }, i) => (
              <View key={`${e.at}-${i}`} style={{ flexDirection: 'row', gap: 6 }}>
                <Ionicons name={l!.icon} size={12} color={TONE[l!.tone]} style={{ marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  <T style={{ color: HOLO.text, fontSize: 11 }}>
                    <T style={{ color: HOLO.text, fontSize: 11, fontWeight: '700' }}>{l!.who}</T> {l!.text}
                    <T style={{ color: HOLO.muted, fontSize: 10 }}> · {clock(e.at)}</T>
                  </T>
                  {l!.detail ? (
                    <T style={{ color: HOLO.muted, fontSize: 10 }} numberOfLines={3}>
                      {l!.detail}
                    </T>
                  ) : null}
                </View>
              </View>
            ))
          ) : (
            <T style={{ color: HOLO.muted, fontSize: 11 }}>Todavía no hay actividad.</T>
          )
        ) : tab === 'consultas' ? (
          qs.length ? (
            [...qs].reverse().map(({ q, a }, i) => (
              <View key={`${q.at}-${i}`} style={styles.card}>
                <T style={styles.who}>
                  {s(q.from)} → {s(q.to)}
                  {q.task ? ` · ${s(q.task)}` : ''} · {clock(q.at)}
                </T>
                <T style={{ color: HOLO.text, fontSize: 11 }}>? {s(q.text)}</T>
                <T style={{ color: a ? '#8be0a4' : HOLO.muted, fontSize: 11 }}>{a ? `↳ ${s(a.text)}` : 'Todavía sin respuesta.'}</T>
              </View>
            ))
          ) : (
            <T style={{ color: HOLO.muted, fontSize: 11 }}>No hubo ninguna.</T>
          )
        ) : returns.length ? (
          [...returns].reverse().map((h, i) => (
            <View key={`${h.at}-${i}`} style={styles.card}>
              <T style={styles.who}>
                {s(h.from)} → {s(h.to)}
                {h.task ? ` · ${s(h.task)}` : ''} · {clock(h.at)}
              </T>
              <T style={{ color: '#f6c945', fontSize: 10 }}>
                {WHEN[s(h.when)] ?? s(h.when)} · devolución {s(h.attempt)}
              </T>
              <T style={{ color: HOLO.muted, fontSize: 11 }}>{s(h.text) || '(sin detalle)'}</T>
            </View>
          ))
        ) : (
          <T style={{ color: HOLO.muted, fontSize: 11 }}>No hubo ninguna.</T>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 28, borderRadius: 14, borderWidth: 1, borderColor: HOLO.line, backgroundColor: 'rgba(4,10,16,0.75)' },
  box: { position: 'absolute', width: '40%', maxWidth: 380, borderRadius: 12, borderWidth: 1, borderColor: HOLO.line, backgroundColor: 'rgba(4,12,18,0.62)', overflow: 'hidden' },
  tabs: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4, paddingTop: 4, borderBottomWidth: 1, borderBottomColor: HOLO.soft },
  tab: { paddingHorizontal: 8, paddingVertical: 5, borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  tabOn: { backgroundColor: 'rgba(110,160,255,0.12)', borderBottomWidth: 2, borderBottomColor: HOLO.cyan },
  card: { gap: 3, padding: 7, borderRadius: 8, borderWidth: 1, borderColor: HOLO.soft },
  who: { color: HOLO.text, fontSize: 11, fontWeight: '700' },
});
