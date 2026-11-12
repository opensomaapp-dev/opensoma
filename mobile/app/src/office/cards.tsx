import { useEffect, useState, type ReactNode } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { T, ToolAvatar } from '@/components/ui';
import { INTEGRATION_ICONS } from '@/constants/integration-icons';
import { toolInfo } from '@/constants/theme';
import type { DemoDeck } from './game/demo';
import type { Achievement, AchievementId, Rarity } from './game/stats';
import { HOLO, HoloLabel, RobotImg } from './holo';
import type { Avatars } from './types';

/*
 * Las cartas de un agente, como en el panel (`panel/src/components/office/Cards.tsx`): su **clase** (el rol), su
 * **arma** (herramienta y modelo) y las de **respaldo**, sus **poderes** (skills), sus **objetos** (integraciones) y
 * los **logros** que va ganando en la sesión, con su rareza. Al tocar una se da vuelta y cuenta para qué sirve. Solo
 * muestran: el equipo se cambia en la PC.
 */

/** El mazo de un rol: lo que devuelve `GET /api/runs/<id>/cards` (o lo que inventa la demo). */
export type Deck = DemoDeck;

type Kind = 'clase' | 'arma' | 'respaldo' | 'poder' | 'objeto' | 'logro';
type Carta = { key: string; kind: Kind; label: string; color: string; name: string; sub: string; text: string; icon: ReactNode; badge?: ReactNode; shine?: boolean };

const KIND = {
  clase: { label: 'Clase', color: '#f6c945' },
  arma: { label: 'Arma', color: '#3ee6f0' },
  respaldo: { label: 'Respaldo', color: '#9fb4d6' },
  poder: { label: 'Poder', color: '#b48cff' },
  objeto: { label: 'Objeto', color: '#5ef2a0' },
} as const;

const RARITY: Record<Rarity, { label: string; color: string }> = {
  comun: { label: 'Común', color: '#9fb4d6' },
  rara: { label: 'Rara', color: '#5aa9ff' },
  epica: { label: 'Épica', color: '#c58cff' },
  legendaria: { label: 'Legendaria', color: '#f6c945' },
};

const veces = (n: number) => (n === 1 ? 'una vez' : `${n} veces`);

/** Cada logro: su nombre, su dibujo y qué cuenta su dorso (con el número que lo explica). */
const LOGRO: Record<AchievementId, { name: string; icon: keyof typeof Ionicons.glyphMap; text: (n: number) => string }> = {
  'nivel-perfecto': { name: 'Nivel perfecto', icon: 'trophy', text: (n) => `Tres estrellas: ${n === 1 ? 'la tarea salió' : `las ${n} tareas salieron`} a la primera, sin errores ni verificaciones fallidas.` },
  'a-la-primera': { name: 'A la primera', icon: 'locate', text: (n) => `${n === 1 ? 'Su tarea quedó hecha' : `Sus ${n} tareas quedaron hechas`} sin volver ni una vez para corregir.` },
  'ojo-de-halcon': { name: 'Ojo de halcón', icon: 'eye', text: (n) => `Encontró algo para corregir y devolvió el trabajo ${veces(n)}.` },
  incansable: { name: 'Incansable', icon: 'flame', text: (n) => `Quien más trabajó en la sesión: ${n} en total.` },
  'segunda-vida': { name: 'Segunda vida', icon: 'flash', text: (n) => `Su herramienta se quedó sin cupo o falló y siguió con una de respaldo (${veces(n)}).` },
  'buen-companero': { name: 'Buen compañero', icon: 'people', text: (n) => `Respondió ${n === 1 ? 'una consulta' : `${n} consultas`} de sus compañeros.` },
  'pregunta-a-tiempo': { name: 'Pregunta a tiempo', icon: 'help-circle', text: (n) => `Consultó antes de suponer (${veces(n)}).` },
  'maestro-de-cartas': { name: 'Maestro de cartas', icon: 'layers', text: (n) => `Usó ${n} cartas distintas de su mazo, entre poderes y objetos.` },
  ahorrador: { name: 'Ahorrador', icon: 'wallet', text: (n) => `Quien menos gastó por paso: unos ${n} tokens cada uno.` },
  entrega: { name: 'Entrega', icon: 'cube', text: () => 'Sacó la entrega de la sesión.' },
};

const W = 112;
const H = 158;

function cartaDeLogro(a: Achievement, avatars: Avatars | null): Carta {
  const l = LOGRO[a.id];
  const r = RARITY[a.rarity];
  return {
    key: `logro:${a.id}:${a.role ?? 'equipo'}`,
    kind: 'logro',
    label: r.label,
    color: r.color,
    name: l.name,
    sub: a.role ?? 'Todo el equipo',
    text: l.text(a.n),
    icon: <Ionicons name={l.icon} size={32} color={r.color} />,
    badge: avatars && a.role ? <RobotImg avatars={avatars} role={a.role} size={24} /> : undefined,
    shine: a.rarity === 'legendaria',
  };
}

const toolName = (tool: string) => toolInfo(tool)?.name ?? tool;

/** El mazo de un agente, en su ficha: una fila de cartas que se desliza (los logros primero). */
export function Mazo({
  role,
  deck,
  tool,
  model,
  logros,
  loading = false,
}: {
  role: string;
  /** Su mazo (`null`: todavía no llegó, o no se pudo leer). */
  deck: Deck | null;
  /** Con qué trabaja ahora (lo que dijo la sesión): manda sobre lo que dice el equipo, por si cambió a una de respaldo. */
  tool: string | null;
  model: string | null;
  logros: Achievement[];
  loading?: boolean;
}) {
  const cartas: Carta[] = logros.map((a) => cartaDeLogro(a, null));
  const k = (kind: keyof typeof KIND) => ({ kind, label: KIND[kind].label, color: KIND[kind].color });
  if (deck) {
    cartas.push({ key: 'clase', ...k('clase'), name: role, sub: deck.base ?? 'Rol del equipo', text: `${deck.description} ${deck.access === 'write' ? 'Puede cambiar archivos del proyecto.' : 'Solo lee: no cambia archivos del proyecto.'}`, icon: <Ionicons name="ribbon" size={32} color={KIND.clase.color} /> });
  }
  const weapon = tool ?? deck?.tool ?? null;
  if (weapon) cartas.push({ key: 'arma', ...k('arma'), name: toolName(weapon), sub: model ?? deck?.model ?? 'Modelo de la herramienta', text: 'Con esta herramienta trabaja en cada paso.', icon: <ToolAvatar tool={weapon} size={44} /> });
  for (const t of deck?.fallback.filter((t) => t !== weapon) ?? []) {
    cartas.push({ key: `respaldo:${t}`, ...k('respaldo'), name: toolName(t), sub: 'Herramienta de respaldo', text: 'Pasa a esta si la suya se queda sin cupo o falla.', icon: <ToolAvatar tool={t} size={44} /> });
  }
  for (const s of deck?.skills ?? []) {
    cartas.push({ key: `poder:${s.id}`, ...k('poder'), name: s.name, sub: s.id, text: s.description || 'Una skill que sigue cuando trabaja.', icon: <Ionicons name="sparkles" size={32} color={KIND.poder.color} /> });
  }
  for (const m of deck?.mcp ?? []) {
    const logo = INTEGRATION_ICONS[m.id];
    cartas.push({
      key: `objeto:${m.id}`,
      ...k('objeto'),
      name: m.title,
      sub: m.remote ? 'Servicio en internet' : 'Corre en esta PC',
      text: m.description || 'Una integración que puede usar mientras trabaja.',
      icon: logo ? <Image source={logo} style={{ width: 40, height: 40, borderRadius: 9 }} accessibilityIgnoresInvertColors /> : <Ionicons name="cube" size={32} color={KIND.objeto.color} />,
    });
  }
  const [flipped, setFlipped] = useState<string | null>(null);
  const poderes = deck?.skills.length ?? 0;
  const objetos = deck?.mcp.length ?? 0;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <HoloLabel>Su mazo</HoloLabel>
        {logros.length ? <T style={{ color: RARITY.legendaria.color, fontSize: 11 }}>{logros.length === 1 ? '1 logro' : `${logros.length} logros`}</T> : null}
        {deck ? <T style={{ color: KIND.poder.color, fontSize: 11 }}>{poderes === 1 ? '1 poder' : `${poderes} poderes`}</T> : null}
        {deck ? <T style={{ color: KIND.objeto.color, fontSize: 11 }}>{objetos === 1 ? '1 objeto' : `${objetos} objetos`}</T> : null}
        <T style={{ color: HOLO.muted, fontSize: 11, marginLeft: 'auto' }}>Tocá una carta para darla vuelta</T>
      </View>
      {cartas.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 6, paddingHorizontal: 2 }}>
          {cartas.map((c, i) => (
            <CartaView key={c.key} carta={c} delay={i * 55} flipped={flipped === c.key} onFlip={() => setFlipped((f) => (f === c.key ? null : c.key))} />
          ))}
        </ScrollView>
      ) : (
        <T style={{ color: HOLO.muted }}>{loading ? 'Barajando…' : 'Todavía no tiene cartas.'}</T>
      )}
    </View>
  );
}

/**
 * Las cartas ganadas en la sesión, para la pantalla de fin de nivel: entran de a una (primero las más raras), cada una
 * con el robot de quien la ganó. Sin logros no muestra nada.
 */
export function Logros({ logros, avatars }: { logros: Achievement[]; avatars: Avatars }) {
  const [flipped, setFlipped] = useState<string | null>(null);
  if (!logros.length) return null;
  const cartas = logros.map((a) => cartaDeLogro(a, avatars));
  return (
    <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: 6 }}>
      <T style={{ color: RARITY.legendaria.color, fontFamily: 'monospace', fontSize: 11, letterSpacing: 3, textTransform: 'uppercase' }}>
        {cartas.length === 1 ? '1 carta ganada' : `${cartas.length} cartas ganadas`}
      </T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ alignSelf: 'stretch' }} contentContainerStyle={{ gap: 8, paddingVertical: 6, paddingHorizontal: 2, flexGrow: 1, justifyContent: 'center' }}>
        {cartas.map((c, i) => (
          <CartaView key={c.key} carta={c} delay={700 + i * 240} reveal flipped={flipped === c.key} onFlip={() => setFlipped((f) => (f === c.key ? null : c.key))} />
        ))}
      </ScrollView>
    </View>
  );
}

/** Una carta: entra con un salto (`reveal`: más marcado, dándose vuelta), y al tocarla gira y muestra su dorso. */
function CartaView({ carta, flipped, onFlip, delay, reveal = false }: { carta: Carta; flipped: boolean; onFlip: () => void; delay: number; reveal?: boolean }) {
  const turn = useSharedValue(0);
  const enter = useSharedValue(0);
  const glow = useSharedValue(0.5);
  useEffect(() => {
    turn.set(withTiming(flipped ? 1 : 0, { duration: 420, easing: Easing.out(Easing.cubic) }));
  }, [flipped, turn]);
  useEffect(() => {
    enter.set(withDelay(delay, withTiming(1, { duration: reveal ? 620 : 300, easing: Easing.out(Easing.back(reveal ? 1.6 : 1.1)) })));
  }, [delay, reveal, enter]);
  useEffect(() => {
    if (carta.shine) glow.set(withRepeat(withSequence(withTiming(1, { duration: 1100 }), withTiming(0.5, { duration: 1100 })), -1));
  }, [carta.shine, glow]);
  const box = useAnimatedStyle(() => ({ opacity: Math.min(1, enter.value * 1.4), transform: [{ translateY: (1 - enter.value) * (reveal ? 26 : 12) }, { scale: 0.8 + 0.2 * enter.value }] }));
  const front = useAnimatedStyle(() => ({ transform: [{ perspective: 700 }, { rotateY: `${turn.value * 180 + (reveal ? (1 - Math.min(1, enter.value)) * 180 : 0)}deg` }] }));
  const back = useAnimatedStyle(() => ({ transform: [{ perspective: 700 }, { rotateY: `${turn.value * 180 + 180}deg` }] }));
  const halo = useAnimatedStyle(() => ({ shadowOpacity: carta.shine ? glow.value : 0.35 }));
  const face = { position: 'absolute', top: 0, left: 0, width: W, height: H, borderRadius: 9, borderWidth: 1, borderColor: carta.color, overflow: 'hidden', backfaceVisibility: 'hidden' } as const;
  return (
    <Animated.View style={[{ width: W, height: H }, box]}>
      <Pressable onPress={onFlip} accessibilityRole="button" accessibilityState={{ selected: flipped }} accessibilityLabel={`${carta.label}: ${carta.name}. ${flipped ? carta.text : 'Tocá para ver qué hace'}`} style={{ width: W, height: H }}>
        <Animated.View style={[{ width: W, height: H, shadowColor: carta.color, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } }, halo]}>
          <Animated.View style={[face, front]}>
            <LinearGradient colors={[`${carta.color}38`, '#060b16', `${carta.color}1f`]} locations={[0, 0.46, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 7, paddingTop: 5, paddingBottom: 7 }}>
              <View style={{ alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <T style={{ color: carta.color, fontSize: 9, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' }}>{carta.label}</T>
                {carta.kind === 'logro' ? <Ionicons name="trophy" size={10} color={carta.color} /> : <View style={{ width: 6, height: 6, backgroundColor: carta.color, transform: [{ rotate: '45deg' }] }} />}
              </View>
              <View style={{ marginTop: 7, width: 60, height: 60, borderRadius: 30, borderWidth: 1, borderColor: `${carta.color}73`, backgroundColor: `${carta.color}1f`, alignItems: 'center', justifyContent: 'center' }}>{carta.icon}</View>
              <T style={{ color: HOLO.text, fontSize: 12, fontWeight: '700', textAlign: 'center', marginTop: 7, lineHeight: 14 }} numberOfLines={2}>
                {carta.name}
              </T>
              <T style={{ color: HOLO.muted, fontSize: 9, fontFamily: 'monospace', textAlign: 'center', marginTop: 'auto' }} numberOfLines={1}>
                {carta.sub}
              </T>
              {carta.badge ? <View style={{ position: 'absolute', right: 4, bottom: 22, width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: carta.color, backgroundColor: '#060b16', alignItems: 'center', justifyContent: 'center' }}>{carta.badge}</View> : null}
            </LinearGradient>
          </Animated.View>
          <Animated.View style={[face, back]}>
            <LinearGradient colors={[`${carta.color}26`, '#060b16']} style={{ flex: 1, padding: 7 }}>
              <T style={{ color: carta.color, fontSize: 9, fontWeight: '800', letterSpacing: 1.2, textTransform: 'uppercase' }} numberOfLines={2}>
                {carta.name}
              </T>
              <T style={{ color: HOLO.text, fontSize: 10.5, lineHeight: 13.5, marginTop: 4 }} numberOfLines={9}>
                {carta.text}
              </T>
            </LinearGradient>
          </Animated.View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}
