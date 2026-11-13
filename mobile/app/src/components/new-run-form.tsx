import { useState } from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, Radius, Space } from '@/constants/theme';
import { Appear, Btn, Card, ErrorBox, Field, Row, T, Touch, tap } from '@/components/ui';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import type { InstalledTeam, RunsList } from '@/lib/types';

const IDEAS = ['Preparar el informe mensual con una planilla y un resumen en PDF', 'Agregar validaciones al formulario de alta', 'Revisar y ordenar la documentación del proyecto'];

const STATUS: Record<string, string> = { done: 'terminada', stopped: 'detenida', blocked: 'bloqueada', failed: 'con error', running: 'cortada' };

/**
 * La especificación como la escribe la persona en el celular: un link (Notion u otra URL) o archivos del proyecto,
 * uno por línea (ej. REQUEST.md). Los archivos de otras carpetas de la PC se eligen desde opensoma.
 */
function specOf(text: string): { kind: 'notion' | 'url' | 'file'; value: string } | null {
  const v = text.trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return { kind: /notion\.(so|site)\//i.test(v) ? 'notion' : 'url', value: v };
  return { kind: 'file', value: v.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join('\n') };
}

/** Una opción para elegir (equipo o de qué sesión parte). */
function Choice({ label, detail, selected, onPress }: { label: string; detail?: string; selected: boolean; onPress: () => void }) {
  return (
    <Touch onPress={onPress} accessibilityLabel={label}>
      <View style={{ borderRadius: Radius.md, padding: Space.md, backgroundColor: selected ? C.brandSoft : C.glass, borderWidth: 1, borderColor: selected ? C.brand : C.glassBorder }}>
        <Row style={{ flexWrap: 'nowrap' }}>
          <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={18} color={selected ? C.brand : C.muted} />
          <View style={{ flex: 1 }}>
            <T numberOfLines={2}>{label}</T>
            {detail ? (
              <T kind="muted" numberOfLines={1}>
                {detail}
              </T>
            ) : null}
          </View>
        </Row>
      </View>
    </Touch>
  );
}

/**
 * Darle una orden nueva al equipo: la orden, la especificación, el equipo y de qué sesión parte (lo mismo que en
 * opensoma). Lo usan la pestaña Nueva y la pantalla de «Nueva sesión» de la Oficina: es uno solo, así piden lo mismo.
 */
export function NewRunForm({ onStarted, ideas = true }: { onStarted: (id: string) => void; ideas?: boolean }) {
  const { api } = useSession();
  const [order, setOrder] = useState('');
  const [specText, setSpecText] = useState('');
  const [team, setTeam] = useState(''); // '' = el equipo por defecto
  const [from, setFrom] = useState(''); // '' = donde está el proyecto ahora
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Equipos instalados y sesiones anteriores: para elegir con qué equipo y desde qué trabajo arrancar (como en opensoma)
  const teams = usePoll(() => api<{ items: InstalledTeam[] }>('GET', '/api/teams'), 30_000);
  const runs = usePoll(() => api<RunsList>('GET', '/api/runs'), 15_000);

  const teamItems = (teams.data?.items ?? []).filter((t) => !t.error);
  const current = runs.data?.current;
  const currentRun = current?.runId ? runs.data?.items.find((r) => r.id === current.runId) : null;
  const previous = (runs.data?.items ?? []).filter((r) => r.branch && !r.working && r.status !== 'waiting_approval' && r.id !== current?.runId).slice(0, 8);
  const busyRun = runs.data?.items.find((r) => r.working || r.status === 'waiting_approval');
  const spec = specOf(specText);
  // Con especificación, la orden es opcional: el equipo hace lo que ella pide
  const effectiveOrder = order.trim() || (spec ? 'Implementar todo lo que pide la especificación.' : '');

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>('POST', '/api/runs', { order: effectiveOrder, spec, team: team || null, from: from || null });
      tap('success');
      setOrder('');
      setSpecText('');
      setFrom('');
      onStarted(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
        {busyRun ? (
          <Appear index={1}>
            <Card glow="warn">
              <T kind="muted">
                Ya hay una sesión trabajando: «{busyRun.order.slice(0, 60)}». Una sesión a la vez: esperá a que termine o detenela.
              </T>
            </Card>
          </Appear>
        ) : null}
        <Appear index={1}>
          <Card>
            <Field value={order} onChangeText={setOrder} placeholder="Ej.: preparar el informe mensual de ventas con una planilla y un resumen en PDF" multiline style={{ minHeight: 140 }} />
            <Field
              label="Especificación (opcional)"
              icon="document-text-outline"
              value={specText}
              onChangeText={setSpecText}
              placeholder="Link de Notion u otra página, o archivos del proyecto (ej. REQUEST.md), uno por línea"
              autoCapitalize="none"
              autoCorrect={false}
              multiline
            />
            {spec ? <T kind="muted">Con especificación, la orden es opcional: el equipo hace lo que ella pide.</T> : null}
          </Card>
        </Appear>
        {teamItems.length > 1 ? (
          <Appear index={2}>
            <T kind="kicker" style={{ marginTop: Space.sm }}>
              Equipo
            </T>
            <View style={{ gap: Space.sm }}>
              {teamItems.map((t) => (
                <Choice
                  key={t.name}
                  label={`${t.name}${t.isDefault ? ' (por defecto)' : ''}`}
                  detail={`${t.roles} roles${t.description ? ` · ${t.description}` : ''}`}
                  selected={(t.isDefault ? '' : t.name) === team}
                  onPress={() => setTeam(t.isDefault ? '' : t.name)}
                />
              ))}
            </View>
          </Appear>
        ) : null}
        {currentRun || previous.length ? (
          <Appear index={3}>
            <T kind="kicker" style={{ marginTop: Space.sm }}>
              Parte de
            </T>
            <View style={{ gap: Space.sm }}>
              <Choice
                label={currentRun ? `Lo que hizo «${currentRun.order.slice(0, 50)}»` : 'Donde está el proyecto ahora'}
                detail={currentRun ? `${currentRun.team ? `equipo ${currentRun.team} · ` : ''}donde está el proyecto ahora` : current?.branch ? `rama ${current.branch}` : undefined}
                selected={from === ''}
                onPress={() => setFrom('')}
              />
              {previous.map((r) => (
                <Choice
                  key={r.id}
                  label={`Lo que hizo «${r.order.slice(0, 50)}»`}
                  detail={`${r.team ? `equipo ${r.team} · ` : ''}${STATUS[r.status] ?? r.status}`}
                  selected={from === r.id}
                  onPress={() => setFrom(r.id)}
                />
              ))}
            </View>
            <T kind="muted">El equipo arranca con ese trabajo ya hecho y recibe el resumen de esa sesión.</T>
          </Appear>
        ) : null}
        <Btn title="Poner a trabajar al equipo" icon="rocket" size="lg" onPress={start} busy={busy} disabled={effectiveOrder.length < 5 || Boolean(busyRun)} />
        {error ? <ErrorBox text={error} /> : null}
        {ideas ? (
          <T kind="kicker" style={{ marginTop: Space.sm }}>
            Ideas
          </T>
        ) : null}
        {(ideas ? IDEAS : []).map((idea, i) => (
          <Appear key={idea} index={i + 4}>
            <Touch onPress={() => setOrder(idea)}>
              <View style={{ borderRadius: Radius.md, padding: Space.md, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBorder }}>
                <Row style={{ flexWrap: 'nowrap' }}>
                  <Ionicons name="bulb-outline" size={16} color={C.warn} />
                  <T kind="muted" style={{ flex: 1 }}>
                    {idea}
                  </T>
                </Row>
              </View>
            </Touch>
          </Appear>
        ))}
    </>
  );
}
