import { Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ErrorBox, Loading, T } from '@/components/ui';
import { TaskDetailContent, useTaskDetail } from '@/components/task-detail';
import { COLUMNS, columnOf } from './game/engine';
import { COLUMN_COLOR, HOLO, HoloBox, HoloLabel, HoloModal, HoloText, RobotImg, TONE_COLOR } from './holo';
import type { Avatars, OfficeSnap } from './types';

/*
 * El pizarrón de tareas, como un holograma (el mismo del panel): cada tarea en su columna, con desplazamiento, y los
 * robots de quienes trabajan o trabajaron en ella. Al tocar una, su detalle completo aparece en el mismo holograma (el
 * de la pantalla de la tarea), con «Volver al pizarrón». En la demo, lo que la Oficina sabe de la tarea.
 */

const LABELS = { pending: 'Por hacer', running: 'En curso', done: 'Hechas', blocked: 'Trabadas' } as const;
const ONE = { pending: 'Por hacer', running: 'En curso', done: 'Hecha', blocked: 'Trabada' } as const;

/** Quiénes trabajan o trabajaron en una tarea (por orden de llegada), y cuáles están trabajando ahora. */
export function workersOf(snap: OfficeSnap, id: string) {
  const info = snap.taskInfo[id];
  const roles = [...(info?.workers ?? [])];
  if (!roles.length && info?.role) roles.push(info.role);
  const now = new Set(snap.actors.filter((a) => a.task === id && a.state === 'work').map((a) => a.role));
  for (const r of now) if (!roles.includes(r)) roles.push(r);
  return { roles, now };
}

export function Tablero({
  snap,
  avatars,
  runId,
  open,
  picked,
  onPick,
  onClose,
  zone = null,
}: {
  snap: OfficeSnap;
  /** El tablero de una zona (al tocar su tablero de la pared, equipos grandes): solo sus tareas, en la columna en que las ve ella. */
  zone?: string | null;
  avatars: Avatars;
  /** La sesión de verdad (para el detalle completo); `null` en la demo. */
  runId: string | null;
  open: boolean;
  /** La tarea abierta (o `null`: las columnas). */
  picked: string | null;
  onPick: (id: string | null) => void;
  onClose: () => void;
}) {
  // Una zona ve las tareas que tiene ahora y las que ya pasó (como hechas): ver `zoneTasks` del motor
  const z = zone ? (snap.zones?.find((x) => x.key === zone) ?? null) : null;
  const ids = z ? Object.keys(z.tasks) : Object.keys(snap.tasks);
  const columnFor = (id: string) => columnOf(z ? z.tasks[id] : snap.tasks[id]);
  return (
    <HoloModal
      visible={open}
      onClose={onClose}
      icon="clipboard"
      title={z ? `Tablero de ${z.label}` : 'Pizarrón de tareas'}
      subtitle={`${snap.title} · ${ids.length === 1 ? '1 tarea' : `${ids.length} tareas`}`}
      scroll={Boolean(picked)}>
      {picked ? (
        <View style={{ gap: 14 }}>
          <Pressable onPress={() => onPick(null)} accessibilityRole="button" style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: HOLO.soft, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 }}>
            <Ionicons name="arrow-back" size={14} color={HOLO.text} />
            <T style={{ color: HOLO.text, fontSize: 13 }}>{z ? 'Volver al tablero' : 'Volver al pizarrón'}</T>
          </Pressable>
          <Workers snap={snap} avatars={avatars} id={picked} />
          {runId ? <RealDetail runId={runId} task={picked} snap={snap} avatars={avatars} /> : <DemoDetail snap={snap} avatars={avatars} id={picked} />}
        </View>
      ) : ids.length === 0 ? (
        <T style={{ color: HOLO.muted, textAlign: 'center', paddingVertical: 40 }}>{z ? 'Esta zona todavía no tiene tareas.' : 'Todavía no hay tareas en el pizarrón.'}</T>
      ) : (
        // Las cuatro columnas a lo ancho (el celular está de costado), cada una con su desplazamiento
        <View style={{ flex: 1, flexDirection: 'row', gap: 10, padding: 12 }}>
          {COLUMNS.map((c) => (
            <Column key={c} snap={snap} avatars={avatars} column={c} ids={ids.filter((id) => columnFor(id) === c)} onPick={onPick} />
          ))}
        </View>
      )}
    </HoloModal>
  );
}

function Column({ snap, avatars, column, ids, onPick }: { snap: OfficeSnap; avatars: Avatars; column: (typeof COLUMNS)[number]; ids: string[]; onPick: (id: string) => void }) {
  const color = COLUMN_COLOR[column];
  return (
    <View style={{ flex: 1, minWidth: 0, borderRadius: 10, borderWidth: 1, borderColor: HOLO.soft, backgroundColor: HOLO.tint }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: HOLO.soft }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color, shadowColor: color, shadowOpacity: 1, shadowRadius: 6 }} />
        <T style={{ color, fontSize: 11, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase', flex: 1 }} numberOfLines={1}>
          {LABELS[column]}
        </T>
        <T style={{ color: HOLO.muted, fontSize: 12 }}>{ids.length}</T>
      </View>
      <ScrollView contentContainerStyle={{ padding: 8, gap: 8 }} indicatorStyle="white">
        {ids.length === 0 ? <T style={{ color: HOLO.muted, textAlign: 'center', paddingVertical: 12 }}>—</T> : null}
        {ids.map((id) => {
          const info = snap.taskInfo[id];
          const { roles, now } = workersOf(snap, id);
          return (
            <Pressable
              key={id}
              onPress={() => onPick(id)}
              accessibilityRole="button"
              accessibilityLabel={`${id}: ${info?.title ?? 'Sin título'}`}
              style={({ pressed }) => ({ gap: 4, borderRadius: 8, borderWidth: 1, borderColor: `${color}44`, borderLeftWidth: 3, borderLeftColor: color, padding: 8, backgroundColor: pressed ? 'rgba(110,160,255,0.10)' : 'transparent' })}>
              <T style={{ color, fontSize: 11, fontFamily: 'monospace' }}>
                {id}
                {now.size ? ' ●' : ''}
              </T>
              <T style={{ color: HOLO.text, fontSize: 13 }} numberOfLines={2}>
                {info?.title ?? 'Sin título'}
              </T>
              {roles.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}>
                  {roles.map((r) => (
                    <RobotImg key={r} avatars={avatars} role={r} size={26} active={now.has(r)} />
                  ))}
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Los robots de la tarea, con su nombre y si está trabajando ahora. */
function Workers({ snap, avatars, id }: { snap: OfficeSnap; avatars: Avatars; id: string }) {
  const { roles, now } = workersOf(snap, id);
  return (
    <HoloBox>
      <HoloLabel>{roles.length === 1 ? 'Quién trabajó en esta tarea' : 'Quiénes trabajaron en esta tarea'}</HoloLabel>
      {roles.length === 0 ? (
        <T style={{ color: HOLO.muted }}>Todavía nadie.</T>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {roles.map((r) => (
            <View key={r} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: HOLO.soft, borderRadius: 8, paddingVertical: 4, paddingRight: 10, paddingLeft: 4 }}>
              <RobotImg avatars={avatars} role={r} size={40} active={now.has(r)} />
              <View>
                <T style={{ color: HOLO.text, fontWeight: '700', fontSize: 13 }}>{r}</T>
                <T style={{ color: now.has(r) ? '#7cc4ff' : HOLO.muted, fontSize: 11 }}>{now.has(r) ? 'Trabajando ahora' : 'Trabajó en ella'}</T>
              </View>
            </View>
          ))}
        </View>
      )}
    </HoloBox>
  );
}

/** El detalle de una sesión de verdad: el mismo de la pantalla de la tarea, con el robot de cada agente. */
function RealDetail({ runId, task, snap, avatars }: { runId: string; task: string; snap: OfficeSnap; avatars: Avatars }) {
  const d = useTaskDetail(runId, task);
  if (!d.data) return d.error ? <ErrorBox text={d.error} /> : <Loading />;
  return (
    <View style={{ gap: 14 }}>
      <TaskDetailContent
        data={d.data}
        task={task}
        renderAgent={(role) => <RobotImg avatars={avatars} role={role} size={30} active={snap.actors.some((a) => a.role === role && a.task === task && a.state === 'work')} />}
      />
    </View>
  );
}

/** El detalle en la demo (no hay una sesión de verdad que leer): lo que la Oficina sabe de la tarea. */
function DemoDetail({ snap, avatars, id }: { snap: OfficeSnap; avatars: Avatars; id: string }) {
  const info = snap.taskInfo[id];
  const column = columnOf(snap.tasks[id] ?? 'pending');
  const color = COLUMN_COLOR[column];
  const working = snap.actors.filter((a) => a.task === id && a.state === 'work');
  return (
    <View style={{ gap: 12 }}>
      <HoloText style={{ fontSize: 17, fontWeight: '800' }}>
        {id}
        {info?.title ? ` — ${info.title}` : ''}
      </HoloText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <T style={{ color, borderWidth: 1, borderColor: color, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 2, fontSize: 12 }}>{ONE[column]}</T>
        {info?.role ? <T style={{ color: HOLO.muted, borderWidth: 1, borderColor: HOLO.soft, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 2, fontSize: 12 }}>{info.role}</T> : null}
        <T style={{ color: HOLO.muted, fontSize: 12 }}>Demo: una sesión inventada</T>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <HoloBox style={{ flex: 1 }}>
          <T style={{ color: HOLO.muted, fontSize: 12 }}>Trabajando ahora</T>
          <T style={{ color: HOLO.text }}>{working.length ? working.map((a) => `${a.key}${a.tool ? ` (${a.tool})` : ''}`).join(', ') : 'Nadie'}</T>
        </HoloBox>
        <HoloBox style={{ flex: 1 }}>
          <T style={{ color: HOLO.muted, fontSize: 12 }}>Verificación</T>
          <T style={{ color: info?.verified === true ? '#4ade80' : info?.verified === false ? '#ff7a7a' : HOLO.text }}>{info?.verified === true ? 'Pasó' : info?.verified === false ? 'Falló' : 'Sin verificar'}</T>
        </HoloBox>
      </View>
      <HoloBox>
        <HoloLabel>Lo que hizo el equipo</HoloLabel>
        {!info?.log.length ? (
          <T style={{ color: HOLO.muted }}>Todavía nadie trabajó en esta tarea.</T>
        ) : (
          info.log.map((f, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {f.role ? <RobotImg avatars={avatars} role={f.role} size={26} /> : <View style={{ width: 26 }} />}
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: TONE_COLOR[f.tone] ?? HOLO.muted }} />
              <T style={{ color: HOLO.text, flex: 1, fontSize: 13 }}>{f.text}</T>
              {f.at ? <T style={{ color: HOLO.muted, fontSize: 11 }}>{hour(f.at)}</T> : null}
            </View>
          ))
        )}
      </HoloBox>
    </View>
  );
}

export const hour = (at: string) => new Date(at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
