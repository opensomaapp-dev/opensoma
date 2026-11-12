import { View } from 'react-native';
import { Space } from '@/constants/theme';
import { Appear, Empty, ErrorBox, Screen, Skeleton, T } from '@/components/ui';
import { QuestionCard } from '@/components/question-card';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import type { PersonQuestion, RunSummary } from '@/lib/types';

/** Consultas de los agentes que esperan tu respuesta, de todas las corridas. */
export default function Consultas() {
  const { api } = useSession();
  const qs = usePoll(async () => {
    const [q, r] = await Promise.all([api<{ items: PersonQuestion[] }>('GET', '/api/questions'), api<{ items: RunSummary[] }>('GET', '/api/runs')]);
    return { items: q.items, orders: Object.fromEntries(r.items.map((x) => [x.id, x.order])) as Record<string, string> };
  }, 8000);
  const n = qs.data?.items.length ?? 0;

  return (
    <Screen onRefresh={qs.reload}>
      <Appear>
        <View style={{ gap: 6, marginBottom: Space.sm }}>
          <T kind="kicker">{n ? `${n} esperando` : 'Al día'}</T>
          <T kind="hero">Consultas</T>
          <T kind="muted">Cuando un agente necesita una decisión que nadie del equipo puede tomar, te pregunta acá.</T>
        </View>
      </Appear>
      {qs.error ? <ErrorBox text={qs.error} /> : null}
      {qs.loading && !qs.data ? <Skeleton height={220} /> : null}
      {qs.data && !n ? <Empty icon="checkmark-done" title="Nada pendiente" text="Cuando el equipo tenga una pregunta para vos, te llega un aviso y aparece acá." /> : null}
      {qs.data?.items.map((q, i) => (
        <Appear key={q.id} index={i + 1}>
          <QuestionCard q={q} showRun={qs.data?.orders[q.run]} onAnswered={qs.reload} />
        </Appear>
      ))}
    </Screen>
  );
}
