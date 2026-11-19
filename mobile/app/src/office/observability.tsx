import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T } from '@/components/ui';
import { compact, duration, type OfficeStats } from './game/stats';
import { HOLO, HoloBox, HoloLabel, HoloModal, HoloText, RobotImg } from './holo';
import type { Avatars, OfficeSnap } from './types';

/*
 * El detalle de las pantallas de observabilidad de la pared, como un holograma (el mismo del panel): consumo, tareas
 * y calidad de la sesión, con gráfico y tablas. Los datos son los de la pantalla Consumo para esta sesión (en la demo,
 * inventados). Solo muestra.
 */

export type Panel = 'consumo' | 'tareas' | 'calidad';

const TABS: { id: Panel; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'consumo', label: 'Consumo', icon: 'speedometer' },
  { id: 'tareas', label: 'Tareas', icon: 'list' },
  { id: 'calidad', label: 'Calidad', icon: 'shield-checkmark' },
];

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

export function Observabilidad({
  snap,
  avatars,
  panel,
  onClose,
  onOpenTask,
}: {
  snap: OfficeSnap;
  avatars: Avatars;
  /** La pestaña con la que abre (la pantalla que se tocó); `null`: cerrada. */
  panel: Panel | null;
  onClose: () => void;
  onOpenTask: (id: string) => void;
}) {
  const [tab, setTab] = useState<Panel>(panel ?? 'consumo');
  // Al abrir desde otra pantalla, arranca en esa
  const [from, setFrom] = useState(panel);
  if (panel !== from) {
    setFrom(panel);
    if (panel) setTab(panel);
  }
  const stats = snap.stats;
  return (
    <HoloModal
      visible={Boolean(panel)}
      onClose={onClose}
      icon="pulse"
      title="Observabilidad de la sesión"
      subtitle={`${snap.title}${stats && !stats.real ? ' · demo: números inventados' : ''}`}
      right={
        <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: HOLO.soft, borderRadius: 8, padding: 2 }}>
          {TABS.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setTab(t.id)}
              accessibilityRole="tab"
              accessibilityState={{ selected: tab === t.id }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6, backgroundColor: tab === t.id ? 'rgba(110,160,255,0.16)' : 'transparent' }}>
              <Ionicons name={t.icon} size={13} color={HOLO.text} style={{ opacity: tab === t.id ? 1 : 0.7 }} />
              <T style={{ color: HOLO.text, fontSize: 12, fontWeight: tab === t.id ? '800' : '400', opacity: tab === t.id ? 1 : 0.7 }}>{t.label}</T>
            </Pressable>
          ))}
        </View>
      }>
      {!stats ? (
        <T style={{ color: HOLO.muted, textAlign: 'center', paddingVertical: 40 }}>Leyendo el consumo de la sesión…</T>
      ) : tab === 'consumo' ? (
        <Consumo snap={snap} stats={stats} avatars={avatars} />
      ) : tab === 'tareas' ? (
        <Tareas snap={snap} stats={stats} onOpenTask={onOpenTask} />
      ) : (
        <Calidad snap={snap} stats={stats} avatars={avatars} />
      )}
    </HoloModal>
  );
}

function Consumo({ snap, stats, avatars }: { snap: OfficeSnap; stats: OfficeStats; avatars: Avatars }) {
  const maxRole = Math.max(1, ...stats.byRole.map((r) => r.tokens));
  const maxTool = Math.max(1, ...stats.byTool.map((x) => x.tokens));
  return (
    <>
      {snap.alert ? (
        <View style={{ borderWidth: 1, borderColor: '#ff7a7a', backgroundColor: 'rgba(255,90,90,0.1)', borderRadius: 10, padding: 10 }}>
          <T style={{ color: '#ffd0d0' }}>{snap.alert}</T>
        </View>
      ) : null}
      <Cards>
        <Card label="Tokens" value={compact(stats.tokens)} />
        <Card label="Llamadas a la IA" value={String(stats.calls)} />
        <Card label="Tiempo de IA" value={stats.aiTimeMs ? duration(stats.aiTimeMs) : '—'} />
        <Card label="Leído de caché" value={pct(stats.cacheHitRate)} hint="de lo que se mandó a la IA" />
      </Cards>
      <Section title="Cómo creció el consumo">
        <Growth values={stats.timeline} />
      </Section>
      <Section title="Por agente">
        <Table
          head={['Agente', 'Tokens', 'Pasos', 'Errores', 'Por paso', 'Retrabajo']}
          widths={[170, 170, 60, 70, 80, 80]}
          rows={stats.byRole.map((r) => ({
            key: r.role,
            cells: [
              <Agent key="a" avatars={avatars} role={r.role} />,
              <Bar key="b" value={r.tokens} max={maxRole} label={compact(r.tokens)} />,
              <Num key="c">{r.steps}</Num>,
              <Num key="d" color={r.failed ? '#ff7a7a' : undefined}>
                {r.failed}
              </Num>,
              <Num key="e">{r.avgMs === null ? '—' : duration(r.avgMs)}</Num>,
              <Num key="f" color={r.rework ? '#f6c945' : undefined}>
                {r.rework}
              </Num>,
            ],
          }))}
        />
      </Section>
      {stats.byTool.length ? (
        <Section title="Por herramienta">
          <Table
            head={['Herramienta', 'Tokens', 'Llamadas']}
            widths={[170, 170, 80]}
            rows={stats.byTool.map((t) => ({ key: t.tool, cells: [<Num key="a">{t.tool}</Num>, <Bar key="b" value={t.tokens} max={maxTool} label={compact(t.tokens)} />, <Num key="c">{t.calls}</Num>] }))}
          />
        </Section>
      ) : null}
    </>
  );
}

function Tareas({ snap, stats, onOpenTask }: { snap: OfficeSnap; stats: OfficeStats; onOpenTask: (id: string) => void }) {
  const total = Object.keys(snap.tasks).length;
  const done = Object.values(snap.tasks).filter((s) => s === 'done').length;
  const doneRows = stats.tasks.filter((t) => t.done);
  const perDone = doneRows.length ? doneRows.reduce((a, t) => a + t.tokens, 0) / doneRows.length : null;
  const max = Math.max(1, ...stats.tasks.map((t) => t.tokens));
  return (
    <>
      <Cards>
        <Card label="Hechas" value={`${done} de ${total}`} hint={total ? `${Math.round((done / total) * 100)}% de avance` : undefined} />
        <Card label="Tokens por tarea hecha" value={perDone === null ? '—' : compact(perDone)} hint="lo que cuesta, en promedio, sacar una" />
        <Card label="Tiempo en tareas" value={duration(stats.tasks.reduce((a, t) => a + t.durationMs, 0))} />
      </Cards>
      <Section title="Lo que consumió cada tarea (tocá una para verla en el pizarrón)">
        {stats.tasks.length === 0 ? (
          <T style={{ color: HOLO.muted }}>Todavía no hay consumo por tarea.</T>
        ) : (
          <Table
            head={['Tarea', 'Tokens', 'Tiempo', 'Pasos', 'Retrabajo', 'Errores', 'Estado']}
            widths={[220, 170, 80, 60, 80, 70, 90]}
            rows={stats.tasks.map((t) => ({
              key: t.task,
              onPress: () => onOpenTask(t.task),
              cells: [
                <View key="a">
                  <T style={{ color: '#7cc4ff', fontFamily: 'monospace', fontSize: 11 }}>{t.task}</T>
                  <T style={{ color: HOLO.text, fontSize: 13 }} numberOfLines={1}>
                    {t.title ?? snap.taskInfo[t.task]?.title ?? ''}
                  </T>
                </View>,
                <Bar key="b" value={t.tokens} max={max} label={compact(t.tokens)} color={t.done ? '#3fb67a' : t.failed ? '#e0644f' : '#5fb3ff'} />,
                <Num key="c">{duration(t.durationMs)}</Num>,
                <Num key="d">{t.steps}</Num>,
                <Num key="e" color={t.rework ? '#f6c945' : undefined}>
                  {t.rework}
                </Num>,
                <Num key="f" color={t.failed ? '#ff7a7a' : undefined}>
                  {t.failed}
                </Num>,
                <Num key="g" color={t.done ? '#8be0a4' : HOLO.muted}>
                  {t.done ? 'Hecha' : 'En camino'}
                </Num>,
              ],
            }))}
          />
        )}
      </Section>
    </>
  );
}

function Calidad({ snap, stats, avatars }: { snap: OfficeSnap; stats: OfficeStats; avatars: Avatars }) {
  const roles = stats.byRole.filter((r) => r.failed || r.rework);
  return (
    <>
      <Cards>
        <Card label="Pruebas" value={`✓ ${snap.checks.ok}  ✗ ${snap.checks.fail}`} hint="verificaciones que pasaron y fallaron" />
        <Card label="Pasos con error" value={String(stats.failed)} hint={stats.calls ? `${Math.round((stats.failed / stats.calls) * 100)}% de las llamadas` : undefined} />
        <Card label="Retrabajo" value={pct(stats.rework.share)} hint={`${stats.rework.steps} paso(s) repetidos`} />
        <Card label="Salidas gigantes" value={String(stats.bigOutputs.count)} hint="comandos que devolvieron demasiado" />
      </Cards>
      <Section title="Errores y retrabajo por agente">
        {roles.length === 0 ? (
          <T style={{ color: '#8be0a4' }}>Ningún agente tuvo errores ni tuvo que rehacer pasos.</T>
        ) : (
          <Table
            head={['Agente', 'Pasos', 'Errores', 'Retrabajo']}
            widths={[200, 70, 80, 90]}
            rows={roles.map((r) => ({
              key: r.role,
              cells: [
                <Agent key="a" avatars={avatars} role={r.role} />,
                <Num key="b">{r.steps}</Num>,
                <Num key="c" color={r.failed ? '#ff7a7a' : undefined}>
                  {r.failed}
                </Num>,
                <Num key="d" color={r.rework ? '#f6c945' : undefined}>
                  {r.rework}
                </Num>,
              ],
            }))}
          />
        )}
      </Section>
      {stats.bigOutputs.top.length ? (
        <Section title="Comandos con salidas gigantes">
          <Table
            head={['Comando', 'Veces', 'Tamaño']}
            widths={[300, 70, 150]}
            rows={stats.bigOutputs.top.map((g) => ({
              key: g.label,
              cells: [
                <Num key="a" mono>
                  {g.label}
                </Num>,
                <Num key="b">{g.count}</Num>,
                <Num key="c">{`${compact(g.chars)} caracteres`}</Num>,
              ],
            }))}
          />
        </Section>
      ) : null}
    </>
  );
}

// ── Piezas ───────────────────────────────────────────────────────────────────────────────────────────────────────

function Cards({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 10 }}>{children}</View>;
}

function Card({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <HoloBox style={{ flex: 1, gap: 2 }}>
      <T style={{ color: HOLO.muted, fontSize: 12 }} numberOfLines={1}>
        {label}
      </T>
      <HoloText style={{ fontSize: 20, fontWeight: '800' }} numberOfLines={1}>
        {value}
      </HoloText>
      {hint ? (
        <T style={{ color: HOLO.muted, fontSize: 11 }} numberOfLines={2}>
          {hint}
        </T>
      ) : null}
    </HoloBox>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <HoloLabel>{title}</HoloLabel>
      {children}
    </View>
  );
}

function Agent({ avatars, role }: { avatars: Avatars; role: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <RobotImg avatars={avatars} role={role} size={28} />
      <T style={{ color: HOLO.text, fontSize: 13, flexShrink: 1 }} numberOfLines={1}>
        {role}
      </T>
    </View>
  );
}

function Num({ children, color, mono }: { children: ReactNode; color?: string; mono?: boolean }) {
  return (
    <T style={{ color: color ?? HOLO.text, fontSize: 13, fontVariant: ['tabular-nums'], fontFamily: mono ? 'monospace' : undefined }} numberOfLines={1}>
      {children}
    </T>
  );
}

/** Tabla del holograma: columnas de ancho fijo y, si no entra, se desplaza de costado. */
function Table({ head, widths, rows }: { head: string[]; widths: number[]; rows: { key: string; cells: ReactNode[]; onPress?: () => void }[] }) {
  return (
    <View style={{ borderRadius: 10, borderWidth: 1, borderColor: HOLO.soft, backgroundColor: HOLO.tint, overflow: 'hidden' }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ minWidth: '100%' }}>
          <View style={{ flexDirection: 'row', backgroundColor: 'rgba(8,24,46,0.95)' }}>
            {head.map((h, i) => (
              <T key={h} style={{ width: widths[i], paddingHorizontal: 10, paddingVertical: 7, color: HOLO.muted, fontSize: 12, fontWeight: '700' }}>
                {h}
              </T>
            ))}
          </View>
          {rows.map((r) => (
            <Pressable key={r.key} onPress={r.onPress} disabled={!r.onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: 'rgba(110,160,255,0.1)', backgroundColor: pressed ? 'rgba(110,160,255,0.08)' : 'transparent' })}>
              {r.cells.map((c, i) => (
                <View key={i} style={{ width: widths[i], paddingHorizontal: 10, paddingVertical: 6 }}>
                  {c}
                </View>
              ))}
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

/** Barra horizontal con su número. */
function Bar({ value, max, label, color = HOLO.cyan }: { value: number; max: number; label: string; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: 'rgba(110,160,255,0.1)', overflow: 'hidden' }}>
        <View style={{ width: `${Math.max(2, (value / max) * 100)}%`, height: 8, borderRadius: 4, backgroundColor: color }} />
      </View>
      <T style={{ color: HOLO.text, fontSize: 12, width: 48, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{label}</T>
    </View>
  );
}

/** Lo acumulado (tokens) a lo largo de la sesión, en columnas con brillo. */
function Growth({ values }: { values: number[] }) {
  if (values.length < 2) return <T style={{ color: HOLO.muted }}>Todavía no hay consumo para graficar.</T>;
  const max = Math.max(1, ...values);
  return (
    <HoloBox>
      <View style={{ height: 120, flexDirection: 'row', alignItems: 'flex-end', gap: 3 }} accessibilityLabel={`Tokens acumulados: ${compact(values.at(-1) ?? 0)}`}>
        {values.map((v, i) => (
          <LinearGradient key={i} colors={['#6ea0ff', 'rgba(110,160,255,0.15)']} style={{ flex: 1, height: `${Math.max(2, (v / max) * 100)}%`, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T style={{ color: HOLO.muted, fontSize: 11 }}>inicio de la sesión</T>
        <T style={{ color: HOLO.muted, fontSize: 11 }}>{compact(values.at(-1) ?? 0)} tokens</T>
      </View>
    </HoloBox>
  );
}
