import { useState } from 'react';
import { Pressable } from 'react-native';
import { router } from 'expo-router';
import { Badge, Btn, Card, ErrorBox, Field, Row, Screen, T, ago } from '@/components/ui';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import type { ProposalSummary } from '@/lib/types';
import { PROPOSAL_STATUS } from '@/components/proposal-status';


/** Armar el equipo con IA: propuestas hechas y una nueva. */
export default function Arquitecto() {
  const { api } = useSession();
  const list = usePoll(() => api<{ items: ProposalSummary[] }>('GET', '/api/architect'), 8000);
  const items = list.data?.items ?? [];
  const [company, setCompany] = useState('');
  const [process, setProcess] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>('POST', '/api/architect', { company, process });
      setCompany('');
      setProcess('');
      router.push({ pathname: '/architect/[id]', params: { id } });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen padTop={false} onRefresh={list.reload}>
      <Card>
        <T kind="h2">Nueva propuesta</T>
        <Field label="La empresa" value={company} onChangeText={setCompany} placeholder="Qué hace, para quién, cómo trabaja hoy" multiline />
        <Field label="El proceso a automatizar" value={process} onChangeText={setProcess} placeholder="Ej.: preparar los informes mensuales para cada cliente" multiline />
        <Btn title="Armar la propuesta" icon="sparkles" onPress={start} busy={busy} disabled={company.trim().length < 10 || process.trim().length < 10} />
      </Card>
      {error ? <ErrorBox text={error} /> : null}
      {items.map((p) => (
        <Pressable key={p.id} onPress={() => router.push({ pathname: '/architect/[id]', params: { id: p.id } })} accessibilityRole="button">
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <Badge {...(PROPOSAL_STATUS[p.status] ?? { label: p.status, tone: 'neutral' })} />
              <T kind="faint">{ago(p.createdAt)}</T>
            </Row>
            <T numberOfLines={2}>{p.company || p.id}</T>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
