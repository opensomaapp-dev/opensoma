import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, Radius, Space } from '@/constants/theme';
import { Appear, Badge, Card, ErrorBox, Loading, Row, Screen, SectionTitle, T, ToolAvatar, Touch, tap, type Tone } from '@/components/ui';
import { HBar, Segmented } from '@/components/charts';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';

type ToolStatus = 'lista' | 'sin-sesion' | 'no-instalada';
type ToolOverview = {
  id: string;
  name: string;
  vendor: string;
  status: ToolStatus;
  detail: string;
  install: string;
  login: string | null;
  docs: string;
  catalogStatus: 'verificado' | 'experimental' | 'consola';
  note: string | null;
  account?: string | null;
};
type Window = { usedPercent: number | null; resetsAt: number | null; renewed?: boolean };
type Limits = {
  exhausted: Record<string, { until: number; message?: string }>;
  usage: Record<string, { plan: string | null; at?: string; windows: Record<string, Window>; monthCredits: number | null }>;
};

const STATUS: Record<ToolStatus, { label: string; tone: Tone; icon: 'checkmark-circle' | 'alert-circle' | 'remove-circle' }> = {
  lista: { label: 'Lista', tone: 'ok', icon: 'checkmark-circle' },
  'sin-sesion': { label: 'Falta iniciar sesión', tone: 'warn', icon: 'alert-circle' },
  'no-instalada': { label: 'No instalada', tone: 'neutral', icon: 'remove-circle' },
};
const KIND: Record<ToolOverview['catalogStatus'], string> = { verificado: 'Probadas', experimental: 'Experimentales', consola: 'Solo consola' };
const WINDOW: Record<string, string> = { five_hour: '5 horas', seven_day: 'Semana' };
const when = (ms: number) => new Date(ms).toLocaleString('es-AR', { weekday: 'short', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });

/**
 * Herramientas de IA de la PC: las instaladas (con su sesión, la cuenta y cuánto queda del plan) y todas las que
 * soporta opensoma con cómo instalarlas. Instalar o iniciar sesión se hace en la PC.
 */
export default function Herramientas() {
  const { api } = useSession();
  // Iniciar sesión o cambiar de cuenta en una herramienta se hace en la PC y no avisa: al entrar a la pantalla y al
  // tirar para refrescar se le pide a la PC que las revise de nuevo. Revisar tarda (~30 s) y el puente no espera
  // tanto: la PC contesta lo que recuerda y revisa por detrás, y acá se vuelve a leer un rato después.
  const again = useRef(true);
  const later = useRef<ReturnType<typeof setTimeout>[]>([]);
  const reloadTools = useRef<() => void>(() => {});
  const tools = usePoll(() => {
    const check = again.current;
    again.current = false;
    if (check) {
      later.current.forEach(clearTimeout);
      later.current = [30_000, 60_000].map((ms) => setTimeout(() => reloadTools.current(), ms));
    }
    return api<{ tools: ToolOverview[] }>('GET', check ? '/api/onboarding?revisar=fondo' : '/api/onboarding');
  }, 120_000);
  useEffect(() => {
    reloadTools.current = tools.reload;
  });
  useEffect(() => () => later.current.forEach(clearTimeout), []);
  const limits = usePoll(() => api<Limits>('GET', '/api/tools/limits'), 60_000);
  const [view, setView] = useState<'instaladas' | 'todas'>('instaladas');
  const [open, setOpen] = useState<string | null>(null);

  if (tools.loading && !tools.data) return <Loading />;
  if (tools.error && !tools.data) return <Screen padTop={false}><ErrorBox text={tools.error} /></Screen>;

  const list = (tools.data?.tools ?? []).filter((t) => t.id !== 'ollama' || t.status !== 'no-instalada');
  const installed = list.filter((t) => t.status !== 'no-instalada');
  const shown = view === 'instaladas' ? installed : list;
  const groups = (['verificado', 'experimental', 'consola'] as const).map((k) => [k, shown.filter((t) => t.catalogStatus === k)] as const).filter(([, l]) => l.length);

  return (
    <Screen padTop={false} onRefresh={() => ((again.current = true), tools.reload(), limits.reload())}>
      <Appear>
        <View style={{ flexDirection: 'row', gap: Space.sm }}>
          <Count value={installed.filter((t) => t.status === 'lista').length} label="listas" color={C.ok} />
          <Count value={installed.filter((t) => t.status === 'sin-sesion').length} label="sin sesión" color={C.warn} />
          <Count value={list.length} label="soportadas" color={C.muted} />
        </View>
      </Appear>
      <Segmented
        value={view}
        options={[
          { value: 'instaladas', label: `Instaladas (${installed.length})` },
          { value: 'todas', label: `Todas (${list.length})` },
        ]}
        onChange={setView}
      />

      {groups.map(([kind, items]) => (
        <View key={kind} style={{ gap: Space.sm }}>
          <SectionTitle>{KIND[kind]}</SectionTitle>
          {items.map((t, i) => (
            <Appear key={t.id} index={i}>
              <ToolCard tool={t} limits={limits.data} open={open === t.id} onToggle={() => setOpen(open === t.id ? null : t.id)} />
            </Appear>
          ))}
        </View>
      ))}
      <T kind="faint" style={{ textAlign: 'center' }}>
        Instalar una herramienta o iniciar sesión se hace en la PC (opensoma te muestra cómo).
      </T>
    </Screen>
  );
}

function Count({ value, label, color }: { value: number; label: string; color: string }) {
  return (
    <View style={{ flex: 1, padding: Space.md, borderRadius: Radius.md, backgroundColor: C.glass, borderWidth: 1, borderColor: C.glassBorder }}>
      <T style={{ fontSize: 24, fontWeight: '800', color }}>{value}</T>
      <T kind="faint">{label}</T>
    </View>
  );
}

function ToolCard({ tool: t, limits, open, onToggle }: { tool: ToolOverview; limits: Limits | null; open: boolean; onToggle: () => void }) {
  const st = STATUS[t.status];
  const off = t.status === 'no-instalada';
  const usage = limits?.usage?.[t.id];
  const windows = Object.entries(usage?.windows ?? {}).filter(([, w]) => w.usedPercent !== null);
  const exhausted = limits?.exhausted?.[t.id];
  return (
    <Touch onPress={onToggle} accessibilityLabel={`${t.name}: ${st.label}`}>
      <Card glow={t.status === 'sin-sesion' || exhausted ? 'warn' : undefined} style={off ? { opacity: 0.7 } : undefined}>
        <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
          <ToolAvatar tool={t.id} size={38} dim={off} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T style={{ fontWeight: '800' }} numberOfLines={1}>
              {t.name}
            </T>
            <T kind="faint" numberOfLines={1}>
              {t.account ?? t.vendor}
              {usage?.plan ? ` · plan ${usage.plan}` : ''}
            </T>
          </View>
          <Badge label={st.label} tone={st.tone} icon={st.icon} />
        </Row>

        {exhausted ? (
          <Row style={{ gap: 6 }}>
            <Ionicons name="battery-dead" size={15} color={C.warn} />
            <T kind="muted">Sin uso hasta {when(exhausted.until)}</T>
          </Row>
        ) : null}
        {windows.map(([name, w]) => (
          <View key={name} style={{ gap: 4 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T kind="faint">{WINDOW[name] ?? name}</T>
              <T kind="faint">
                {Math.round(w.usedPercent!)}% usado{w.resetsAt ? ` · se renueva ${when(w.resetsAt)}` : ''}
              </T>
            </Row>
            <HBar value={w.usedPercent!} max={100} color={(w.usedPercent ?? 0) >= 80 ? C.warn : C.brand} />
          </View>
        ))}
        {/* Se renovó sin una lectura nueva: no se sabe cuánto lleva (no es 0%) */}
        {Object.values(usage?.windows ?? {}).some((w) => w.renewed) ? (
          <T kind="faint">
            {Object.entries(usage?.windows ?? {})
              .filter(([, w]) => w.renewed)
              .map(([name]) => WINDOW[name] ?? name)
              .join(' y ')}
            : se renovó y no hay datos nuevos{usage?.at ? ` desde ${new Date(usage.at).toLocaleString('es-AR', { day: 'numeric', month: 'short', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })}` : ''}. Se mide cuando un paso corre con {t.name}; si la usás por fuera, también consume el plan.
          </T>
        ) : null}
        {usage?.monthCredits ? <T kind="faint">Créditos usados este mes: {usage.monthCredits.toFixed(2).replace('.', ',')}</T> : null}

        {open ? (
          <View style={{ gap: Space.sm, marginTop: Space.xs }}>
            {t.detail && !off ? <T kind="muted">{t.detail}</T> : null}
            {off ? <Command label="Instalar" value={t.install} /> : null}
            {t.status !== 'lista' && t.login ? <Command label="Iniciar sesión" value={t.login} /> : null}
            {t.note ? (
              <Row style={{ flexWrap: 'nowrap', gap: 6, alignItems: 'flex-start' }}>
                <Ionicons name="information-circle" size={16} color={C.cyan} />
                <T kind="muted" style={{ flex: 1 }}>
                  {t.note}
                </T>
              </Row>
            ) : null}
          </View>
        ) : null}
      </Card>
    </Touch>
  );
}

/** Un comando para correr en la PC, con un botón para copiarlo (por ejemplo, para mandárselo por mail). */
function Command({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const isUrl = /^https?:/.test(value);
  return (
    <View style={{ gap: 4 }}>
      <T kind="kicker">{label}</T>
      <Row style={{ flexWrap: 'nowrap', gap: Space.sm, padding: Space.sm, borderRadius: Radius.sm, backgroundColor: 'rgba(0,0,0,0.3)', borderWidth: 1, borderColor: C.glassBorder }}>
        <T kind="mono" style={{ flex: 1 }} selectable>
          {value}
        </T>
        {!isUrl ? (
          <Touch
            onPress={async () => {
              await Clipboard.setStringAsync(value);
              tap('success');
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            accessibilityLabel={`Copiar: ${value}`}>
            <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={18} color={copied ? C.ok : C.muted} />
          </Touch>
        ) : null}
      </Row>
    </View>
  );
}
