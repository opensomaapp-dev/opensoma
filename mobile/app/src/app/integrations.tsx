import { Image, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { C, Space, toolInfo } from '@/constants/theme';
import { INTEGRATION_ICONS } from '@/constants/integration-icons';
import { Appear, Badge, Card, Empty, ErrorBox, Loading, Row, Screen, SectionTitle, T, ToolAvatar, type Tone } from '@/components/ui';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';

type McpYaml = { command?: string; args?: string[]; env?: Record<string, string>; url?: string; headers?: Record<string, string>; auth?: 'oauth' };
type TeamData = {
  exists: boolean;
  team: { name?: string; mcp?: Record<string, McpYaml>; roles?: Record<string, { tool?: string; mcp?: string[] }> } | null;
  order: string[];
  secrets: { name: string; set: boolean }[];
};
type ToolsData = {
  catalog: { name: string; title: string; description: string }[];
  oauth: Record<string, { connected: boolean }>;
  secretsSet?: Record<string, boolean>;
};
type FlowsData = { flujos: { id: string; nombre: string; auth: { tipo: string } }[]; claves: string[] };

type Status = { label: string; tone: Tone; icon: 'checkmark-circle' | 'alert-circle' | 'desktop-outline' };

const flowKey = (id: string) => `FLUJO_${id.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_CLAVE`;

/** Ícono de la integración (assets/integrations); las personalizadas, una pieza genérica. */
function IntegrationIcon({ name, size = 26 }: { name: string; size?: number }) {
  const icon = INTEGRATION_ICONS[name];
  if (icon) return <Image source={icon} style={{ width: size, height: size, borderRadius: size * 0.22 }} accessibilityIgnoresInvertColors />;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.22, borderWidth: 1, borderColor: C.glassBorder, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name="extension-puzzle" size={size * 0.55} color={C.muted} />
    </View>
  );
}

/**
 * Integraciones de cada agente, solo para mirar: qué tiene asignado cada rol del equipo y si está lista para usarse.
 * Se configuran en la PC (opensoma → Integraciones).
 */
export default function Integraciones() {
  const { api } = useSession();
  const team = usePoll(() => api<TeamData>('GET', '/api/team'), 60_000);
  const tools = usePoll(() => api<ToolsData>('GET', '/api/tools'), 60_000);
  const flows = usePoll(() => api<FlowsData>('GET', '/api/tools/flows'), 60_000);

  if ((team.loading && !team.data) || (tools.loading && !tools.data)) return <Loading />;
  const error = team.error ?? tools.error;
  if (error && !team.data) return <Screen padTop={false}><ErrorBox text={error} /></Screen>;

  const t = team.data?.team;
  const servers = t?.mcp ?? {};
  const roles = t?.roles ?? {};
  const order = team.data?.order?.length ? team.data.order : Object.keys(roles);
  const secretSet = new Map([...(team.data?.secrets ?? []).map((s) => [s.name, s.set] as const), ...Object.entries(tools.data?.secretsSet ?? {})]);
  const title = (name: string) => tools.data?.catalog.find((c) => c.name === name)?.title ?? name;
  const used = new Set(Object.values(roles).flatMap((r) => r.mcp ?? []));
  const unused = Object.keys(servers).filter((n) => !used.has(n));

  function status(name: string): Status {
    const s = servers[name];
    if (!s) return { label: 'No está en el equipo', tone: 'danger', icon: 'alert-circle' };
    if (s.auth === 'oauth') {
      return tools.data?.oauth[name]?.connected
        ? { label: 'Conectada', tone: 'ok', icon: 'checkmark-circle' }
        : { label: 'Falta conectar', tone: 'warn', icon: 'alert-circle' };
    }
    if (s.command === 'opensoma' && s.args?.includes('flujos-mcp')) {
      const list = flows.data?.flujos ?? [];
      if (!list.length) return { label: 'Sin flujos', tone: 'warn', icon: 'alert-circle' };
      const missing = list.filter((f) => f.auth.tipo !== 'ninguna' && !flows.data?.claves.includes(flowKey(f.id)));
      return missing.length
        ? { label: `Falta la clave de ${missing.length === 1 ? '1 flujo' : `${missing.length} flujos`}`, tone: 'warn', icon: 'alert-circle' }
        : { label: 'Lista', tone: 'ok', icon: 'checkmark-circle' };
    }
    const vars = [...Object.values(s.env ?? {}), ...Object.values(s.headers ?? {})].flatMap((v) => [...v.matchAll(/\$\{([A-Z0-9_]+)\}/gi)].map((m) => m[1]));
    if (vars.some((v) => !secretSet.get(v))) return { label: 'Falta la clave', tone: 'warn', icon: 'alert-circle' };
    if (s.command && !vars.length) return { label: 'Lista (corre en la PC)', tone: 'ok', icon: 'desktop-outline' };
    return { label: 'Lista', tone: 'ok', icon: 'checkmark-circle' };
  }

  function Integration({ name, last }: { name: string; last: boolean }) {
    const st = status(name);
    const isN8n = servers[name]?.command === 'opensoma';
    const flowNames = isN8n ? (flows.data?.flujos ?? []).map((f) => f.nombre) : [];
    return (
      <View style={{ paddingVertical: 8, gap: 4, borderBottomWidth: last ? 0 : 1, borderBottomColor: C.glassBorder }}>
        <Row style={{ flexWrap: 'nowrap', gap: Space.sm }}>
          <IntegrationIcon name={name} />
          <T style={{ flex: 1, fontWeight: '600' }} numberOfLines={2}>
            {title(name)}
          </T>
          <Badge label={st.label} tone={st.tone} icon={st.icon} />
        </Row>
        {flowNames.length ? (
          <T kind="faint" style={{ paddingLeft: 34 }} numberOfLines={3}>
            Flujos: {flowNames.join(' · ')}
          </T>
        ) : null}
      </View>
    );
  }

  return (
    <Screen padTop={false} onRefresh={() => (team.reload(), tools.reload(), flows.reload())}>
      <T kind="muted">
        Qué integraciones puede usar cada agente del equipo{t?.name ? ` «${t.name}»` : ''} y si están listas. Se agregan y se conectan en la PC:
        opensoma → Integraciones.
      </T>

      {team.data && !team.data.exists ? <Empty icon="people" title="Sin equipo" text="Este proyecto todavía no tiene equipo." /> : null}
      {team.data?.exists && !Object.keys(servers).length ? (
        <Empty icon="extension-puzzle" title="Sin integraciones" text="El equipo todavía no tiene integraciones. Se agregan en la PC: opensoma → Integraciones." />
      ) : null}

      {Object.keys(servers).length
        ? order.map((id, i) => {
            const mine = roles[id]?.mcp ?? [];
            return (
              <Appear key={id} index={i}>
                <Card>
                  <Row style={{ flexWrap: 'nowrap', gap: Space.md }}>
                    <ToolAvatar tool={roles[id]?.tool} size={34} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T style={{ fontWeight: '800' }} numberOfLines={1}>
                        {id}
                      </T>
                      <T kind="faint">{toolInfo(roles[id]?.tool).name}</T>
                    </View>
                    <Badge label={mine.length ? `${mine.length}` : '0'} tone={mine.length ? 'cyan' : 'neutral'} icon="extension-puzzle" />
                  </Row>
                  {mine.length ? (
                    <View style={{ marginTop: Space.sm }}>
                      {mine.map((name, j) => (
                        <Integration key={name} name={name} last={j === mine.length - 1} />
                      ))}
                    </View>
                  ) : (
                    <T kind="faint" style={{ marginTop: Space.sm }}>
                      No usa integraciones.
                    </T>
                  )}
                </Card>
              </Appear>
            );
          })
        : null}

      {unused.length ? (
        <>
          <SectionTitle>Sin agente asignado</SectionTitle>
          <Card>
            <T kind="faint">Están en el equipo pero ningún agente las usa.</T>
            {unused.map((name, j) => (
              <Integration key={name} name={name} last={j === unused.length - 1} />
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
