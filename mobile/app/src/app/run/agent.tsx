import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, Space, toolInfo } from '@/constants/theme';
import { Appear, Btn, Card, Empty, ErrorBox, Loading, Prose, Screen, T, ToolAvatar, hexAlpha } from '@/components/ui';
import { formatDuration } from '@/lib/roles';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import type { RunDetail, RunEvent } from '@/lib/types';

type Step = {
  step: number;
  task: string | null;
  tool: string;
  model: string | null;
  fallback: boolean;
  at: string;
  lines: { kind: 'tool' | 'text' | 'note' | 'ask'; text: string; at: string }[];
  end?: { ok: boolean; cut: boolean; durationMs: number | null; costUsd: number | null; summary: string; error: string };
};

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const LINES = 40;

/** Log de un agente en una sesión: sus pasos, uno por tarjeta, con lo que fue haciendo (comandos, archivos, mensajes). */
export default function Agente() {
  const { id, role } = useLocalSearchParams<{ id: string; role: string }>();
  const { api } = useSession();
  // Todos los eventos de la sesión (se piden de a poco, solo los nuevos)
  const acc = useRef<{ next: number; events: RunEvent[] }>({ next: 0, events: [] });
  const run = usePoll(async () => {
    const d = await api<RunDetail>('GET', `/api/runs/${encodeURIComponent(id)}?since=${acc.current.next}`);
    acc.current = { next: d.next, events: [...acc.current.events, ...d.events] };
    return { ...d, events: acc.current.events };
  }, 4000);
  const [now, setNow] = useState(() => Date.now());
  const running = run.data?.state?.status === 'running' && !run.data?.stale;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);

  const steps = useMemo(() => {
    const out = new Map<number, Step>();
    for (const e of run.data?.events ?? []) {
      if (e.type === 'step_started' && e.role === role) {
        out.set(Number(e.step), {
          step: Number(e.step),
          task: e.task ? str(e.task) : null,
          tool: str(e.tool),
          model: e.model ? str(e.model) : null,
          fallback: Boolean(e.fallback),
          at: e.at,
          lines: [],
        });
      } else if (e.type === 'activity' && e.role === role) {
        out.get(Number(e.step))?.lines.push({ kind: e.kind === 'tool' ? 'tool' : 'text', text: str(e.text), at: e.at });
      } else if (e.type === 'step_finished' && e.role === role) {
        const s = out.get(Number(e.step));
        if (s)
          s.end = {
            ok: Boolean(e.ok),
            cut: Boolean(e.cut),
            durationMs: typeof e.durationMs === 'number' ? e.durationMs : null,
            costUsd: typeof e.costUsd === 'number' ? e.costUsd : null,
            summary: str(e.summary || e.result),
            error: str(e.error),
          };
      } else if (e.type === 'handoff' && (e.from === role || e.to === role)) {
        // La devolución queda en el último paso de este rol
        const last = [...out.values()].pop();
        last?.lines.push({
          kind: 'note',
          text:
            e.from === role
              ? `Le devolvió ${e.task ? str(e.task) : 'el trabajo'} a ${str(e.to)}: ${str(e.text)}`
              : `${str(e.from)} le devolvió ${e.task ? str(e.task) : 'el trabajo'}: ${str(e.text)}`,
          at: e.at,
        });
      } else if (e.type === 'question' && (e.from === role || e.to === role)) {
        const text = e.from === role ? `Le preguntó a ${str(e.to)}: ${str(e.text)}` : `${str(e.from)} le preguntó: ${str(e.text)}`;
        [...out.values()].pop()?.lines.push({ kind: 'ask', text, at: e.at });
      } else if (e.type === 'answer' && (e.from === role || e.to === role)) {
        const text = e.from === role ? `Le respondió a ${str(e.to)}: ${str(e.text)}` : `${str(e.from)} le respondió: ${str(e.text)}`;
        [...out.values()].pop()?.lines.push({ kind: 'ask', text, at: e.at });
      }
    }
    return [...out.values()].reverse();
  }, [run.data?.events, role]);

  if (run.loading && !run.data) return <Loading />;
  const snapRole = run.data?.state?.teamSnapshot?.roles.find((r) => r.id === role);
  const tool = toolInfo(snapRole?.tool);

  return (
    <Screen padTop={false} onRefresh={run.reload}>
      <Stack.Screen options={{ title: role }} />
      {run.error && !run.data ? <ErrorBox text={run.error} /> : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.md }}>
        <ToolAvatar tool={snapRole?.tool} size={40} />
        <View style={{ flex: 1 }}>
          <T style={{ fontWeight: '800', fontSize: 18 }}>{role}</T>
          <T kind="muted">
            {tool.name}
            {snapRole?.model ? ` · ${snapRole.model}` : ''} · {steps.length} paso{steps.length === 1 ? '' : 's'}
          </T>
        </View>
      </View>

      {!steps.length ? <Empty icon="hourglass-outline" title="Todavía no trabajó" text="Este agente espera su turno en la sesión." /> : null}
      {steps.map((s, i) => (
        <Appear key={s.step} index={Math.min(i, 6)}>
          <StepCard s={s} now={now} live={running && !s.end} />
        </Appear>
      ))}
    </Screen>
  );
}

function StepCard({ s, now, live }: { s: Step; now: number; live: boolean }) {
  const [all, setAll] = useState(false);
  const color = live ? C.cyan : !s.end ? C.faint : s.end.cut ? C.faint : s.end.ok ? C.ok : C.danger;
  const label = live ? 'trabajando' : !s.end ? 'cortado' : s.end.cut ? 'cortado' : s.end.ok ? 'terminó' : 'falló';
  const lines = all ? s.lines : s.lines.slice(-LINES);
  const ms = s.end?.durationMs ?? (live ? now - Date.parse(s.at) : null);
  return (
    <Card glow={live ? 'cyan' : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.sm }}>
        <T style={{ fontWeight: '800' }}>Paso {s.step}</T>
        {s.task ? <T kind="muted">· {s.task}</T> : null}
        <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name={live ? 'radio-button-on' : s.end?.ok ? 'checkmark' : 'alert-circle'} size={13} color={color} />
          <T style={{ color, fontSize: 12, fontWeight: '700' }}>{label}</T>
        </View>
      </View>
      <T kind="faint">
        {toolInfo(s.tool).name}
        {s.fallback ? ' (respaldo)' : ''}
        {ms !== null ? ` · ${formatDuration(ms)}` : ''}
         · {new Date(s.at).toLocaleTimeString('es-AR', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })}
      </T>

      {s.end?.error ? (
        <View style={{ backgroundColor: hexAlpha(C.danger, 0.1), borderRadius: 10, padding: 8, marginTop: 8 }}>
          <T style={{ color: C.danger }}>{s.end.error}</T>
        </View>
      ) : null}
      {s.end?.summary ? (
        <View style={{ marginTop: 8 }}>
          <Prose text={s.end.summary} />
        </View>
      ) : null}

      {s.lines.length ? (
        <View style={{ marginTop: 10, gap: 4, borderTopWidth: 1, borderTopColor: C.glassBorder, paddingTop: 8 }}>
          {s.lines.length > LINES && !all ? <T kind="faint">… {s.lines.length - LINES} líneas antes</T> : null}
          {lines.map((l, i) =>
            l.kind === 'tool' ? (
              <T key={i} kind="mono" style={{ fontSize: 11 }} numberOfLines={3}>
                $ {l.text}
              </T>
            ) : l.kind === 'note' || l.kind === 'ask' ? (
              <View key={i} style={{ flexDirection: 'row', gap: 6 }}>
                <Ionicons name={l.kind === 'ask' ? 'help-circle' : 'return-down-back'} size={12} color={l.kind === 'ask' ? C.cyan : C.warn} style={{ marginTop: 2 }} />
                <T style={{ color: l.kind === 'ask' ? C.cyan : C.warn, fontSize: 12, flex: 1 }}>{l.text}</T>
              </View>
            ) : (
              <T key={i} kind="muted" style={{ fontSize: 13 }}>
                {l.text}
              </T>
            ),
          )}
          {s.lines.length > LINES ? <Btn title={all ? 'Ver menos' : `Ver todo (${s.lines.length})`} variant="ghost" onPress={() => setAll(!all)} /> : null}
        </View>
      ) : null}
    </Card>
  );
}
