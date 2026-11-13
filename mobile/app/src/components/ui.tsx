import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, G, Radius, Space, TOOLS, toolInfo } from '@/constants/theme';
import { TOOL_CATALOG } from '@/constants/tool-catalog';
import { TOOL_ICONS } from '@/constants/tool-icons';
import type { RunStatus } from '@/lib/types';

export type IconName = keyof typeof Ionicons.glyphMap;
export type Tone = 'brand' | 'cyan' | 'ok' | 'warn' | 'danger' | 'neutral';

const TONE: Record<Tone, { fg: string; bg: string }> = {
  brand: { fg: '#b9b0ff', bg: C.brandSoft },
  cyan: { fg: C.cyan, bg: C.cyanSoft },
  ok: { fg: C.ok, bg: C.okSoft },
  warn: { fg: C.warn, bg: C.warnSoft },
  danger: { fg: C.danger, bg: C.dangerSoft },
  neutral: { fg: C.muted, bg: C.neutralSoft },
};
export const toneColor = (t: Tone) => TONE[t].fg;

/** Vibración corta al tocar (en el navegador no hace nada). */
export function tap(kind: 'light' | 'success' | 'warning' = 'light') {
  if (Platform.OS === 'web') return;
  if (kind === 'success') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  else if (kind === 'warning') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  else Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}

// ─── Fondo ───────────────────────────────────────────────────────────────────

/** El fondo de todas las pantallas: medianoche con dos resplandores de color arriba (aurora). */
export function Backdrop() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg }]} />
      {/* Degradados sin bordes: violeta desde arriba a la izquierda, cian desde arriba a la derecha */}
      <LinearGradient colors={['rgba(124,108,255,0.26)', 'rgba(124,108,255,0.06)', 'rgba(124,108,255,0)']} locations={[0, 0.45, 1]} style={[StyleSheet.absoluteFill, { bottom: '45%' }]} start={{ x: 0.2, y: 0 }} end={{ x: 0.2, y: 1 }} />
      <LinearGradient colors={['rgba(34,211,238,0.16)', 'rgba(34,211,238,0)']} style={[StyleSheet.absoluteFill, { bottom: '55%' }]} start={{ x: 0.8, y: 0 }} end={{ x: 0.8, y: 1 }} />
    </View>
  );
}

/** Pantalla con scroll, fondo aurora y "tirar para refrescar". */
export function Screen({ children, onRefresh, refreshing = false, padTop = true }: { children: ReactNode; onRefresh?: () => void; refreshing?: boolean; padTop?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Backdrop />
      <ScrollView
        contentContainerStyle={{ padding: Space.lg, paddingTop: padTop ? insets.top + Space.md : Space.md, gap: Space.md, paddingBottom: 130 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.brand} colors={[C.brand]} progressBackgroundColor={C.bgSoft} /> : undefined}>
        {children}
      </ScrollView>
    </View>
  );
}

/** Aparece con un deslizamiento suave (los elementos de una lista, uno tras otro). */
export function Appear({ children, index = 0, style }: { children: ReactNode; index?: number; style?: StyleProp<ViewStyle> }) {
  // Animación propia (y no `entering`): las de entrada automáticas a veces quedaban a medio camino, transparentes
  const t = useSharedValue(0);
  useEffect(() => {
    t.set(withDelay(Math.min(index, 8) * 55, withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) })));
  }, [index, t]);
  const anim = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ translateY: (1 - t.value) * 14 }] }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

// ─── Texto ───────────────────────────────────────────────────────────────────

type TKind = 'hero' | 'title' | 'h2' | 'body' | 'muted' | 'faint' | 'label' | 'mono' | 'kicker';
const TEXT: Record<TKind, TextStyle> = {
  hero: { fontSize: 34, fontWeight: '800', color: C.ink, letterSpacing: -0.8, lineHeight: 40 },
  title: { fontSize: 24, fontWeight: '800', color: C.ink, letterSpacing: -0.4 },
  h2: { fontSize: 17, fontWeight: '700', color: C.ink, letterSpacing: -0.2 },
  body: { fontSize: 15, color: C.ink, lineHeight: 22 },
  muted: { fontSize: 14, color: C.muted, lineHeight: 20 },
  faint: { fontSize: 12, color: C.faint },
  label: { fontSize: 13, fontWeight: '600', color: C.muted },
  mono: { fontSize: 12, color: C.muted, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) },
  kicker: { fontSize: 11, fontWeight: '800', color: C.faint, letterSpacing: 1.4, textTransform: 'uppercase' },
};

export function T({ children, kind = 'body', style, numberOfLines, selectable }: { children: ReactNode; kind?: TKind; style?: StyleProp<TextStyle>; numberOfLines?: number; selectable?: boolean }) {
  return (
    <Text style={[TEXT[kind], style]} numberOfLines={numberOfLines} selectable={selectable}>
      {children}
    </Text>
  );
}

// ─── Superficies ─────────────────────────────────────────────────────────────

/** Tarjeta de vidrio. `glow` le pone un borde de color (lo que necesita atención). */
export function Card({ children, glow, style, padded = true }: { children: ReactNode; glow?: Tone; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  const border = glow ? TONE[glow].fg : C.glassBorder;
  return (
    <View style={[styles.card, { borderColor: glow ? hexAlpha(border, 0.45) : border }, glow && { shadowColor: border, shadowOpacity: 0.35, shadowRadius: 18, elevation: 0 }, style]}>
      <LinearGradient colors={glow ? [hexAlpha(TONE[glow].fg, 0.14), 'rgba(255,255,255,0.02)'] : G.card} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} />
      <View style={padded ? { padding: Space.lg, gap: Space.sm } : undefined}>{children}</View>
    </View>
  );
}

/** Tocable con un leve achique y vibración (la sensación de "botón físico"). */
export function Touch({ children, onPress, disabled, style, haptic = true, accessibilityLabel }: { children: ReactNode; onPress?: () => void; disabled?: boolean; style?: StyleProp<ViewStyle>; haptic?: boolean; accessibilityLabel?: string }) {
  const scale = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPressIn={() => scale.set(withTiming(0.96, { duration: 90 }))}
      onPressOut={() => scale.set(withTiming(1, { duration: 220, easing: Easing.out(Easing.back(2)) }))}
      onPress={() => {
        if (haptic) tap();
        onPress?.();
      }}>
      <Animated.View style={[anim, style, disabled && { opacity: 0.45 }]}>{children}</Animated.View>
    </Pressable>
  );
}

// ─── Botones ─────────────────────────────────────────────────────────────────

/**
 * Si la acción del botón devuelve una promesa (retomar, aprobar, enviar…), el botón queda ocupado hasta que termina:
 * muestra el indicador de carga y no se puede tocar de nuevo (evita repetir la acción con varios toques).
 */
function usePendingPress(onPress: () => unknown) {
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const press = () => {
    if (running.current) return;
    const result = onPress();
    if (result && typeof (result as Promise<unknown>).then === 'function') {
      running.current = true;
      setPending(true);
      (result as Promise<unknown>)
        .catch(() => {})
        .finally(() => {
          running.current = false;
          if (mounted.current) setPending(false);
        });
    }
  };
  return [press, pending] as const;
}

export function Btn({
  title,
  onPress,
  icon,
  variant = 'primary',
  disabled,
  busy,
  style,
  size = 'md',
}: {
  title: string;
  onPress: () => unknown;
  icon?: IconName;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
  size?: 'md' | 'lg';
}) {
  const [press, pending] = usePendingPress(onPress);
  const working = busy || pending;
  const h = size === 'lg' ? 54 : 46;
  const gradient = variant === 'primary' ? G.brand : variant === 'danger' ? G.danger : variant === 'success' ? G.ok : null;
  const fg = gradient ? '#fff' : variant === 'ghost' ? '#b9b0ff' : C.ink;
  const content = (
    <View style={{ height: h, paddingHorizontal: Space.lg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Space.sm }}>
      {working ? <ActivityIndicator color={fg} size="small" /> : icon ? <Ionicons name={icon} size={18} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: size === 'lg' ? 16 : 15, fontWeight: '700', letterSpacing: -0.1 }}>{title}</Text>
    </View>
  );
  return (
    <Touch onPress={press} disabled={disabled || working} accessibilityLabel={title} style={style}>
      {gradient ? (
        <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: Radius.md, shadowColor: gradient[0], shadowOpacity: 0.5, shadowRadius: 14 }}>
          {content}
        </LinearGradient>
      ) : (
        <View style={{ borderRadius: Radius.md, backgroundColor: variant === 'secondary' ? C.glassStrong : 'transparent', borderWidth: variant === 'secondary' ? 1 : 0, borderColor: C.glassBorder }}>{content}</View>
      )}
    </Touch>
  );
}

/** Botón redondo con ícono (barra superior, enviar). */
export function IconBtn({ icon, onPress, gradient, size = 44, disabled, label }: { icon: IconName; onPress: () => unknown; gradient?: readonly [string, string]; size?: number; disabled?: boolean; label: string }) {
  const [press, pending] = usePendingPress(onPress);
  return (
    <Touch onPress={press} disabled={disabled || pending} accessibilityLabel={label}>
      {gradient ? (
        <LinearGradient colors={gradient} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
          {pending ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name={icon} size={size * 0.45} color="#fff" />}
        </LinearGradient>
      ) : (
        <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: C.glassStrong, borderWidth: 1, borderColor: C.glassBorder }}>
          {pending ? <ActivityIndicator color={C.ink} size="small" /> : <Ionicons name={icon} size={size * 0.45} color={C.ink} />}
        </View>
      )}
    </Touch>
  );
}

// ─── Campos ──────────────────────────────────────────────────────────────────

export function Field(props: TextInputProps & { label?: string; icon?: IconName }) {
  const { label, icon, style, ...rest } = props;
  return (
    <View style={{ gap: Space.xs }}>
      {label ? <T kind="label">{label}</T> : null}
      <View style={styles.field}>
        {icon ? <Ionicons name={icon} size={18} color={C.faint} style={{ marginTop: rest.multiline ? 13 : 0 }} /> : null}
        <TextInput
          placeholderTextColor={C.faint}
          selectionColor={C.brand}
          {...rest}
          style={[{ flex: 1, minHeight: 48, color: C.ink, fontSize: 15, paddingVertical: Space.md }, rest.multiline && { minHeight: 110, textAlignVertical: 'top' }, style]}
        />
      </View>
    </View>
  );
}

// ─── Insignias y estados ─────────────────────────────────────────────────────

export function Badge({ label, tone = 'neutral', icon }: { label: string; tone?: Tone; icon?: IconName }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', backgroundColor: TONE[tone].bg, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
      {icon ? <Ionicons name={icon} size={12} color={TONE[tone].fg} /> : null}
      <Text style={{ color: TONE[tone].fg, fontSize: 12, fontWeight: '700' }}>{label}</Text>
    </View>
  );
}

/** Punto que late: algo está pasando ahora. */
export function LiveDot({ color = C.cyan, size = 8 }: { color?: string; size?: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1, false));
  }, [p]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.6 * (1 - p.value), transform: [{ scale: 1 + p.value * 1.8 }] }));
  return (
    <View style={{ width: size * 3, height: size * 3, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ position: 'absolute', width: size, height: size, borderRadius: size, backgroundColor: color }, ring]} />
      <View style={{ width: size, height: size, borderRadius: size, backgroundColor: color }} />
    </View>
  );
}

const STATUS: Record<RunStatus, { label: string; tone: Tone }> = {
  starting: { label: 'Arrancando', tone: 'neutral' },
  running: { label: 'Trabajando', tone: 'cyan' },
  waiting_approval: { label: 'Espera tu aprobación', tone: 'warn' },
  done: { label: 'Terminada', tone: 'ok' },
  failed: { label: 'Falló', tone: 'danger' },
  stopped: { label: 'Detenida', tone: 'danger' },
  blocked: { label: 'Bloqueada', tone: 'danger' },
};
export const statusTone = (s: RunStatus) => (STATUS[s] ?? STATUS.starting).tone;

export function StatusBadge({ status, stale }: { status: RunStatus; stale?: boolean }) {
  if (stale) return <Badge label="Se cortó" tone="danger" icon="alert-circle" />;
  const s = STATUS[status] ?? STATUS.starting;
  if (status === 'running') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: TONE.cyan.bg, borderRadius: Radius.pill, paddingRight: 10, alignSelf: 'flex-start' }}>
        <LiveDot size={6} />
        <Text style={{ color: TONE.cyan.fg, fontSize: 12, fontWeight: '700', marginLeft: -4 }}>{s.label}</Text>
      </View>
    );
  }
  return <Badge label={s.label} tone={s.tone} icon={status === 'waiting_approval' ? 'pause-circle' : status === 'done' ? 'checkmark-circle' : status === 'starting' ? 'time' : 'alert-circle'} />;
}

/** Barra de progreso con degradado. */
export function Progress({ value, colors = G.aurora, height = 6 }: { value: number; colors?: readonly [string, string]; height?: number }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.set(withTiming(Math.max(0, Math.min(1, value)), { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [value, w]);
  const anim = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={{ height, borderRadius: height, backgroundColor: C.glassStrong, overflow: 'hidden' }}>
      <Animated.View style={[{ height: '100%', borderRadius: height, overflow: 'hidden' }, anim]}>
        <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </View>
  );
}

/** Número grande con su etiqueta (tablero de inicio). */
export function Stat({ value, label, icon, colors }: { value: string | number; label: string; icon: IconName; colors: readonly [string, string] }) {
  return (
    <View style={[styles.card, { flex: 1, padding: Space.md, gap: 6, borderColor: C.glassBorder }]}>
      <LinearGradient colors={G.card} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={colors} style={{ width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={16} color="#fff" />
      </LinearGradient>
      <Text style={{ color: C.ink, fontSize: 26, fontWeight: '800', letterSpacing: -0.6 }}>{value}</Text>
      <T kind="faint" numberOfLines={1}>
        {label}
      </T>
    </View>
  );
}

/** Avatar de una herramienta (Claude, Codex…): su logo oficial sobre un mosaico oscuro; sin logo, su color e ícono. */
export function ToolAvatar({ tool, size = 40, dim }: { tool: string | null | undefined; size?: number; dim?: boolean }) {
  const t = toolInfo(tool);
  const logo = TOOL_ICONS[tool ?? ''];
  if (logo) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size * 0.32,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#15171f',
          borderWidth: 1,
          borderColor: C.glassBorderStrong,
          opacity: dim ? 0.35 : 1,
        }}>
        <Image source={logo} style={{ width: size * 0.66, height: size * 0.66, borderRadius: size * 0.12 }} resizeMode="contain" accessibilityIgnoresInvertColors />
      </View>
    );
  }
  // Del catálogo, sin logo: sus letras sobre el color de su marca (como en opensoma)
  const cat = TOOL_CATALOG[tool ?? ''];
  if (cat && !TOOLS[tool ?? '']) {
    return (
      <View style={{ width: size, height: size, borderRadius: size * 0.32, alignItems: 'center', justifyContent: 'center', backgroundColor: cat.color, opacity: dim ? 0.35 : 1 }}>
        <Text style={{ color: '#fff', fontWeight: '800', fontSize: size * (cat.mark.length > 1 ? 0.34 : 0.44), letterSpacing: -0.5 }}>{cat.mark}</Text>
      </View>
    );
  }
  return (
    <LinearGradient colors={t.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: size * 0.32, alignItems: 'center', justifyContent: 'center', opacity: dim ? 0.35 : 1 }}>
      <Ionicons name={t.icon as IconName} size={size * 0.5} color="#fff" />
    </LinearGradient>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Space.sm }}>
      <T kind="kicker">{children}</T>
      {action}
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: Space.sm, flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function ErrorBox({ text }: { text: string }) {
  return (
    <Card glow="danger">
      <Row>
        <Ionicons name="alert-circle" size={18} color={C.danger} />
        <T style={{ flex: 1, fontWeight: '600' }}>{text}</T>
      </Row>
    </Card>
  );
}

export function Empty({ icon, title, text, action }: { icon: IconName; title?: string; text: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', gap: Space.md, paddingVertical: Space.xxl * 1.5, paddingHorizontal: Space.lg }}>
      <LinearGradient colors={['rgba(124,108,255,0.25)', 'rgba(34,211,238,0.10)']} style={{ width: 76, height: 76, borderRadius: 26, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.glassBorder }}>
        <Ionicons name={icon} size={34} color="#c9c2ff" />
      </LinearGradient>
      {title ? <T kind="h2" style={{ textAlign: 'center' }}>{title}</T> : null}
      <T kind="muted" style={{ textAlign: 'center' }}>
        {text}
      </T>
      {action}
    </View>
  );
}

/** Rectángulo que "respira" mientras carga. */
export function Skeleton({ height = 92, style }: { height?: number; style?: StyleProp<ViewStyle> }) {
  const o = useSharedValue(0.35);
  useEffect(() => {
    o.set(withRepeat(withSequence(withTiming(0.8, { duration: 700 }), withTiming(0.35, { duration: 700 })), -1, false));
  }, [o]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ height, borderRadius: Radius.lg, backgroundColor: C.glassStrong }, anim, style]} />;
}

export function Loading() {
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: Space.lg, gap: Space.md, paddingTop: 100 }}>
      <Backdrop />
      <Skeleton height={140} />
      <Skeleton />
      <Skeleton />
    </View>
  );
}

/** Texto en markdown simple, legible (títulos, listas, negritas sin asteriscos). */
export function Prose({ text }: { text: string }) {
  const lines = text.replace(/\r/g, '').split('\n');
  return (
    <View style={{ gap: 4 }}>
      {lines.map((raw, i) => {
        if (/^```/.test(raw) || /^\|?\s*-{3,}/.test(raw)) return null;
        const line = stripLinks(raw).replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
        if (/^#{1,2}\s/.test(line)) return <T key={i} kind="h2" style={{ marginTop: Space.sm }}>{line.replace(/^#+\s/, '')}</T>;
        if (/^#{3,}\s/.test(line)) return <T key={i} style={{ fontWeight: '700', marginTop: Space.xs }}>{line.replace(/^#+\s/, '')}</T>;
        if (/^\s*[-*]\s/.test(line))
          return (
            <View key={i} style={{ flexDirection: 'row', gap: Space.sm, paddingLeft: Space.xs }}>
              <Text style={{ color: C.brand, fontSize: 15 }}>•</Text>
              <T style={{ flex: 1 }}>{line.replace(/^\s*[-*]\s/, '')}</T>
            </View>
          );
        if (/^\|/.test(line)) return <T key={i} kind="mono">{line.split('|').slice(1, -1).map((s) => s.trim()).join('  ·  ')}</T>;
        if (!line.trim()) return <View key={i} style={{ height: 4 }} />;
        return <T key={i}>{line}</T>;
      })}
    </View>
  );
}

export function ago(iso: string) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'recién';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} d`;
}


/** "#rrggbb" + transparencia → "rgba(…)". */
export function hexAlpha(hex: string, a: number) {
  if (!hex.startsWith('#') || hex.length < 7) return hex;
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const styles = StyleSheet.create({
  card: { borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden', backgroundColor: 'rgba(12,14,22,0.6)' },
  field: { flexDirection: 'row', alignItems: 'center', gap: Space.sm, borderWidth: 1, borderColor: C.glassBorder, borderRadius: Radius.md, paddingHorizontal: Space.md, backgroundColor: 'rgba(255,255,255,0.04)' },
});

/** Texto en markdown → una línea legible (para tarjetas y títulos): sin #, viñetas, negritas ni saltos. */
export function plain(text: string) {
  return stripLinks(String(text ?? ''))
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\*\*|__|`/g, '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .join(' · ');
}

/** [texto](enlace) → texto (los enlaces de markdown, legibles en el celular). */
export function stripLinks(text: string) {
  return (
    String(text ?? '')
      .replace(/\[([^\]]+)\]\((<[^>]*>|[^)]*)\)/g, '$1')
      // Un enlace que quedó cortado (el texto se recortó): queda el texto, sin la dirección a medias
      .replace(/\[([^\]]+)\]\([^)]*$/g, '$1…')
  );
}
