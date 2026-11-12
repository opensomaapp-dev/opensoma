import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, Space } from '@/constants/theme';
import type { RunEvent } from '@/lib/types';
import { Card, T, ToolAvatar, Touch, hexAlpha } from './ui';

/**
 * Lo que pasó entre los agentes de la sesión (como "Consultas" y "Devoluciones" del panel):
 * las devoluciones (un agente le devuelve trabajo a otro, con el motivo) y las preguntas con su respuesta.
 */

const WHEN: Record<string, string> = {
  changes_requested: 'pidió cambios',
  conflicto: 'conflicto al integrar',
  tests_fallan: 'los tests fallan',
};

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const clock = (iso: string) => new Date(iso).toLocaleTimeString('es-AR', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });

type Item = { key: string; at: string; from: string; to: string; task: string | null; text: string; tag?: string; answer?: { text: string; at: string } | null };

/** Devoluciones y pares pregunta → respuesta (la respuesta es la siguiente de quien fue consultado a quien preguntó). */
export function exchanges(events: RunEvent[]) {
  const returns: Item[] = [];
  const questions: Item[] = [];
  events.forEach((e, i) => {
    if (e.type === 'handoff') {
      returns.push({ key: `h${i}`, at: e.at, from: str(e.from), to: str(e.to), task: e.task ? str(e.task) : null, text: str(e.text), tag: WHEN[str(e.when)] ?? (e.when ? str(e.when) : undefined) });
    } else if (e.type === 'question') {
      const a = events.slice(i + 1).find((x) => x.type === 'answer' && x.from === e.to && x.to === e.from && (x.task ?? null) === (e.task ?? null));
      questions.push({ key: `q${i}`, at: e.at, from: str(e.from), to: str(e.to), task: e.task ? str(e.task) : null, text: str(e.text), answer: a ? { text: str(a.text), at: a.at } : null });
    }
  });
  return { returns: returns.reverse(), questions: questions.reverse() };
}

export function Exchanges({ events, toolOf }: { events: RunEvent[]; toolOf: (role: string) => string | undefined }) {
  const { returns, questions } = exchanges(events);
  const [tab, setTab] = useState<'returns' | 'questions'>(returns.length || !questions.length ? 'returns' : 'questions');
  if (!returns.length && !questions.length) return null;
  const list = tab === 'returns' ? returns : questions;
  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: Space.sm, marginBottom: Space.sm }}>
        <Segment active={tab === 'returns'} label={`Devoluciones (${returns.length})`} icon="return-down-back" onPress={() => setTab('returns')} />
        <Segment active={tab === 'questions'} label={`Preguntas (${questions.length})`} icon="help-circle" onPress={() => setTab('questions')} />
      </View>
      {!list.length ? (
        <T kind="muted">{tab === 'returns' ? 'Ningún agente devolvió trabajo.' : 'Los agentes no se hicieron preguntas.'}</T>
      ) : (
        list.map((it, i) => <ExchangeRow key={it.key} it={it} kind={tab} toolOf={toolOf} first={i === 0} />)
      )}
    </Card>
  );
}

function Segment({ active, label, icon, onPress }: { active: boolean; label: string; icon: 'return-down-back' | 'help-circle'; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      style={{
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingVertical: 8,
        borderRadius: 10,
        backgroundColor: active ? C.glassStrong : 'transparent',
        borderWidth: 1,
        borderColor: active ? C.glassBorderStrong : C.glassBorder,
      }}>
      <Ionicons name={icon} size={14} color={active ? C.ink : C.muted} />
      <T style={{ fontSize: 13, fontWeight: '700', color: active ? C.ink : C.muted }}>{label}</T>
    </Pressable>
  );
}

function ExchangeRow({ it, kind, toolOf, first }: { it: Item; kind: 'returns' | 'questions'; toolOf: (role: string) => string | undefined; first: boolean }) {
  const [open, setOpen] = useState(false);
  const color = kind === 'returns' ? C.warn : C.cyan;
  return (
    <Touch onPress={() => setOpen(!open)} haptic={false} accessibilityLabel={`${it.from} a ${it.to}`}>
      <View style={{ paddingVertical: Space.sm, gap: 6, borderTopWidth: first ? 0 : 1, borderTopColor: C.glassBorder }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <ToolAvatar tool={toolOf(it.from)} size={22} />
          <T style={{ fontWeight: '800', flexShrink: 1 }} numberOfLines={1}>
            {it.from}
          </T>
          <Ionicons name="arrow-forward" size={13} color={C.faint} />
          <ToolAvatar tool={toolOf(it.to)} size={22} />
          <T style={{ fontWeight: '800', flexShrink: 1 }} numberOfLines={1}>
            {it.to}
          </T>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          {it.task ? <Chip text={it.task} /> : null}
          {it.tag ? <Chip text={it.tag} color={color} /> : null}
          <T kind="faint" style={{ marginLeft: 'auto' }}>
            {clock(it.at)}
          </T>
        </View>
        <View style={{ borderLeftWidth: 2, borderLeftColor: hexAlpha(color, 0.6), paddingLeft: 8 }}>
          <T kind="muted" numberOfLines={open ? undefined : 4}>
            {it.text}
          </T>
        </View>
        {kind === 'questions' ? (
          it.answer ? (
            <View style={{ borderLeftWidth: 2, borderLeftColor: hexAlpha(C.ok, 0.6), paddingLeft: 8, gap: 2 }}>
              <T style={{ color: C.ok, fontSize: 12, fontWeight: '700' }}>
                Respuesta de {it.to} · {clock(it.answer.at)}
              </T>
              <T kind="muted" numberOfLines={open ? undefined : 4}>
                {it.answer.text}
              </T>
            </View>
          ) : (
            <T kind="faint">Sin respuesta todavía</T>
          )
        ) : null}
        {!open && (it.text.length > 180 || (it.answer?.text.length ?? 0) > 180) ? <T style={{ color: C.cyan, fontSize: 12 }}>Ver todo</T> : null}
      </View>
    </Touch>
  );
}

function Chip({ text, color }: { text: string; color?: string }) {
  return (
    <View style={{ borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, backgroundColor: color ? hexAlpha(color, 0.14) : C.glassStrong }}>
      <T style={{ fontSize: 11, fontWeight: '700', color: color ?? C.muted }}>{text}</T>
    </View>
  );
}
