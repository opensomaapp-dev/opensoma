import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, Radius, Space, toolInfo } from '@/constants/theme';
import { formatDuration, type RoleLive } from '@/lib/roles';
import { T, ToolAvatar, Touch, hexAlpha } from './ui';

const STATUS: Record<RoleLive['status'], { label: string; color: string; icon: 'checkmark' | 'alert-circle' | 'ellipse-outline' | 'radio-button-on' }> = {
  working: { label: 'trabajando', color: C.cyan, icon: 'radio-button-on' },
  done: { label: 'listo', color: C.ok, icon: 'checkmark' },
  failed: { label: 'falló', color: C.danger, icon: 'alert-circle' },
  idle: { label: 'en espera', color: C.faint, icon: 'ellipse-outline' },
};

/** Tarjeta de un agente en la sesión (como el tablero del equipo del panel). Tocarla abre lo que hizo. */
export function RoleCard({ role, now, onPress }: { role: RoleLive; now: number; onPress: () => void }) {
  const st = STATUS[role.status];
  const tool = toolInfo(role.tool);
  const dots = role.dots.slice(-24);
  return (
    <Touch onPress={onPress} accessibilityLabel={`Ver lo que hizo ${role.id}`}>
      <View
        style={{
          borderRadius: Radius.md,
          borderWidth: 1,
          borderColor: role.status === 'working' ? hexAlpha(C.cyan, 0.7) : C.glassBorder,
          backgroundColor: C.glass,
          overflow: 'hidden',
          flexDirection: 'row',
        }}
      >
        <View style={{ width: 4, backgroundColor: role.status === 'idle' ? C.glassBorder : st.color }} />
        <View style={{ flex: 1, padding: Space.md, gap: 8 }}>
          {/* Nombre y estado */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Space.sm }}>
            <T style={{ fontWeight: '800', fontSize: 16, flexShrink: 1 }} numberOfLines={1}>
              {role.id}
            </T>
            {role.replicas > 1 ? (
              <View style={{ backgroundColor: C.glassStrong, borderRadius: 6, paddingHorizontal: 5 }}>
                <T kind="faint">×{role.replicas}</T>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 'auto' }}>
              <Ionicons name={st.icon} size={13} color={st.color} />
              <T style={{ color: st.color, fontSize: 12, fontWeight: '700' }}>{st.label}</T>
            </View>
          </View>

          {/* Herramienta */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <ToolAvatar tool={role.tool} size={22} />
            <T kind="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
              {tool.name}
              {role.model ? <T kind="faint"> · {role.model}</T> : null}
            </T>
          </View>

          {/* Lo que está haciendo ahora */}
          {role.working.map((w) => (
            <View key={w.step} style={{ backgroundColor: hexAlpha(C.cyan, 0.08), borderRadius: 10, padding: 8, gap: 2 }}>
              <T style={{ fontWeight: '700' }}>
                {w.task ?? 'trabajando'} · {formatDuration(now - Date.parse(w.since))}
              </T>
              {w.last ? (
                <T kind="mono" numberOfLines={1} style={{ color: C.faint, fontSize: 11 }}>
                  {w.last}
                </T>
              ) : null}
            </View>
          ))}

          {/* Números */}
          {role.steps || role.status === 'working' ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: Space.md, rowGap: 4 }}>
              <Stat icon="footsteps-outline" text={String(role.steps)} />
              {role.workedMs ? <Stat icon="time-outline" text={formatDuration(role.workedMs)} /> : null}
              {role.returnsIn ? <Stat icon="return-down-back" text={`${role.returnsIn} recibida${role.returnsIn > 1 ? 's' : ''}`} color={C.warn} /> : null}
              {role.returnsOut ? <Stat icon="return-up-forward" text={`${role.returnsOut} devuelta${role.returnsOut > 1 ? 's' : ''}`} color={C.warn} /> : null}
            </View>
          ) : (
            <T kind="faint">espera su turno</T>
          )}

          {/* Un cuadradito por paso */}
          {dots.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {dots.map((d) => (
                <View
                  key={d.step}
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 3,
                    backgroundColor: d.ok === null ? C.cyan : d.cut ? C.glassBorder : d.ok ? C.ok : C.danger,
                    borderWidth: d.fallback ? 1.5 : 0,
                    borderColor: C.warn,
                  }}
                />
              ))}
            </View>
          ) : null}

          {role.canReturnTo.length ? (
            <T kind="faint">
              Puede devolver a <T style={{ color: C.muted, fontSize: 12 }}>{role.canReturnTo.join(', ')}</T>
            </T>
          ) : null}

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <T style={{ color: C.cyan, fontSize: 12, fontWeight: '700' }}>Ver lo que hizo</T>
            <Ionicons name="chevron-forward" size={13} color={C.cyan} />
          </View>
        </View>
      </View>
    </Touch>
  );
}

/** Aviso de aprobación después de un rol (como en el panel). */
export function GateChip({ gate }: { gate: RoleLive['gate'] }) {
  if (gate === 'none' || gate === 'done') return null;
  const waiting = gate === 'waiting';
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        borderRadius: 10,
        borderWidth: 1,
        borderStyle: waiting ? 'solid' : 'dashed',
        borderColor: C.warn,
        backgroundColor: waiting ? hexAlpha(C.warn, 0.12) : 'transparent',
        paddingHorizontal: 10,
        paddingVertical: 6,
      }}
    >
      <Ionicons name="pause-circle" size={14} color={C.warn} />
      <T style={{ color: C.warn, fontSize: 12, fontWeight: waiting ? '800' : '600' }}>
        {waiting ? 'Esperando tu aprobación' : 'Aprobación tuya antes de seguir'}
      </T>
    </View>
  );
}

function Stat({
  icon,
  text,
  color,
}: {
  icon: 'footsteps-outline' | 'time-outline' | 'cash-outline' | 'return-down-back' | 'return-up-forward';
  text: string;
  color?: string;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <Ionicons name={icon} size={13} color={color ?? C.muted} />
      <T style={{ color: color ?? C.muted, fontSize: 12 }}>{text}</T>
    </View>
  );
}
