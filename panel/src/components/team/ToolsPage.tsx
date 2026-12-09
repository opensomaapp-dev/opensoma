"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Loader2, PauseCircle, Plug, Plus, Save, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { ToolBadge } from "@/components/runs/run-parts";
import { TOOL_NAMES, useConsoles } from "@/components/consoles/ConsoleSessions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  type CatalogTool,
  type OAuthState,
  type ToolLogin,
  TeamSaveError,
  disconnectTool,
  getTeam,
  getToolsCatalog,
  saveConnections,
  saveTeam,
  startToolLogin,
  testTool,
} from "@/lib/api/team";
import { type McpDraft, type TeamDraft, draftFromEditor, draftToYaml, mcpDrafts, mcpYaml, newKey } from "@/lib/team-draft";
import { cn } from "@/lib/utils";
import { useEditorSnapshot } from "@/lib/editor-snapshot";
import type { Tool } from "@/types/run";
import type { McpYaml, TeamEditorData, ToolId } from "@/types/team";
import { SecretRow } from "./TeamEditor";
import { FlowsEditor } from "./FlowsEditor";
import { IntegrationIcon } from "./IntegrationIcon";
import { Loading } from "@/components/feedback/Loading";
import { tr } from "@/i18n/text";

const WHERE: Record<ToolId, string> = {
  "claude-code": ".mcp.json",
  opencode: "opencode.json",
  cursor: ".cursor/mcp.json",
  kiro: tr(".kiro/agents/team-<rol>.json (dentro de cada agente)"),
  copilot: tr("se le pasan en cada paso (copilot --additional-mcp-config)"),
  codex: tr("se le pasan en cada paso (codex exec -c mcp_servers…)"),
  ollama: tr("opencode.json (corre por OpenCode)"),
};

export function ToolsPage() {
  // El equipo puede cambiar fuera de esta pantalla (un pack, Armar con IA, la terminal): se relee al abrirla
  const team = useQuery({ queryKey: ["team"], queryFn: getTeam, staleTime: Infinity, refetchOnMount: "always" });
  const catalog = useQuery({ queryKey: ["tools-catalog"], queryFn: getToolsCatalog, staleTime: Infinity });
  // Con una sesión trabajando el equipo se relee solo: lo que se está editando no se pisa (ver editor-snapshot)
  const snap = useEditorSnapshot(team.data, async () => {
    await catalog.refetch();
    return team.refetch();
  });
  if (team.isError) return <p className="p-6 text-ui text-danger">{String(team.error)}</p>;
  if (!snap.data || !catalog.data) return <Loading className="p-6" label={tr("Cargando integraciones…")} />;
  // (sin equipo también: las conexiones son del proyecto y las usa el arquitecto para leer de dónde sale el trabajo)
  return (
    <Tools
      key={snap.key}
      data={snap.data}
      catalog={catalog.data.catalog}
      connections={catalog.data.connections ?? {}}
      oauth={catalog.data.oauth}
      secretsSet={catalog.data.secretsSet ?? {}}
      dirtyRef={snap.dirty}
      reload={snap.reload}
      reloadConnections={async () => void (await catalog.refetch())}
    />
  );
}

/** Al volver del login del servicio (?conectado=notion o ?error=…) se avisa y se limpia la URL. */
function useLoginResult() {
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const ok = p.get("conectado");
    const error = p.get("error");
    if (ok) toast.success(tr("{ok} conectado. El acceso se renueva solo.", { ok }));
    if (error) toast.error(`No se pudo conectar: ${error}`);
    if (ok || error) window.history.replaceState(null, "", "/integrations");
  }, []);
}

function Tools({
  data,
  catalog,
  connections,
  oauth,
  secretsSet,
  dirtyRef,
  reload,
  reloadConnections,
}: {
  data: TeamEditorData;
  catalog: CatalogTool[];
  /** Las conexiones del proyecto (con las que el equipo por defecto ya tenía). */
  connections: Record<string, McpYaml>;
  oauth: OAuthState;
  secretsSet: Record<string, boolean>;
  dirtyRef: { current: boolean };
  reload: () => Promise<void>;
  reloadConnections: () => Promise<void>;
}) {
  useLoginResult();
  // Sin equipo, un borrador sin agentes: lo que se edita son las conexiones del proyecto
  const [draft, setDraft] = useState<TeamDraft>(() => {
    const d = draftFromEditor(data.exists ? data : { ...data, team: { version: 1, name: data.projectName || "proyecto", roles: {} }, order: [] }, data.projectName)!;
    return { ...d, mcp: mcpDrafts(connections) };
  });
  // Las que el equipo ya tenía en su archivo: siguen ahí aunque ningún agente las use todavía
  const [teamHad] = useState(() => new Set(Object.keys(data.team?.mcp ?? {})));
  // Las del equipo (${VAR} en team.yaml) y las que piden las herramientas del catálogo (ej. el cliente de Google)
  const [secrets, setSecrets] = useState(() => [
    ...data.secrets,
    ...Object.entries(secretsSet)
      .filter(([name]) => !data.secrets.some((s) => s.name === name))
      .map(([name, set]) => ({ name, set })),
  ]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const update = (fn: (d: TeamDraft) => TeamDraft) => {
    setDraft(fn);
    setDirty(true);
    dirtyRef.current = true;
  };

  async function save() {
    setSaving(true);
    try {
      // Las conexiones quedan en el proyecto (las usan el arquitecto y cualquier equipo)…
      await saveConnections(mcpYaml(draft.mcp));
      // …y el equipo por defecto lleva las que usan sus agentes (o las que ya tenía)
      if (data.exists) {
        const used = new Set(draft.roles.flatMap((r) => r.mcp));
        await saveTeam(draftToYaml({ ...draft, mcp: draft.mcp.filter((m) => used.has(m.name) || teamHad.has(m.name)) }));
      }
      toast.success(data.exists ? tr("Integraciones guardadas y agentes actualizados") : tr("Integraciones guardadas"));
      await reload();
    } catch (err) {
      const extra = err instanceof TeamSaveError && err.problems.length ? `: ${err.problems[0]}` : "";
      toast.error(`${err instanceof Error ? err.message : String(err)}${extra}`);
      setSaving(false);
    }
  }

  function addFromCatalog(c: CatalogTool) {
    const m: McpDraft = {
      key: newKey(),
      name: c.name,
      kind: c.server.auth === "tool" ? "tool" : c.server.auth === "oauth" ? "oauth" : c.server.url ? "url" : "command",
      command: c.server.command ?? "",
      args: (c.server.args ?? []).join(" "),
      url: c.server.url ?? "",
      env: Object.entries(c.server.env ?? c.server.headers ?? {}).map(([k, v]) => ({ k, v })),
    };
    update((d) => ({
      ...d,
      mcp: [...d.mcp, m],
      // Se asigna a los roles que suelen necesitarla (por su agente base)
      roles: d.roles.map((r) => (c.suggestedRoles.includes(r.base) && !r.mcp.includes(c.name) ? { ...r, mcp: [...r.mcp, c.name] } : r)),
    }));
  }

  const configured = new Set(draft.mcp.map((m) => m.name));
  const available = catalog.filter((c) => !c.hidden && !configured.has(c.name));
  const groups = [
    { id: "automatizacion", title: tr("Automatizaciones"), hint: tr("Flujos de n8n o cualquier webhook: el agente los dispara con los datos que armes acá.") },
    { id: "social", title: tr("Redes sociales"), hint: tr("Para que un agente publique o programe posts. Cada servicio usa su propia cuenta (y su plan).") },
    { id: "google", title: tr("Google"), hint: tr("Gmail, Drive, Calendar, Docs, Sheets y Slides oficiales de Google (en vista previa). Piden crear una vez tu cliente de Google: docs/es/integraciones/google-cliente-oauth.md.") },
    { id: "otras", title: tr("Desarrollo y documentación"), hint: null },
  ] as const;

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 p-4 sm:p-6">
        <header className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold text-ink">{tr("Integraciones (MCP)")}</h2>
            <p className="mt-1 max-w-3xl text-ui text-ink-muted">
              {tr("Conectá Notion, Jira, GitHub, Gmail, Drive, redes sociales y más. Quedan listas para el proyecto: Armar con IA las usa para leer de dónde sale el trabajo (aunque todavía no tengas equipo), y en Equipos elegís qué agentes las usan. Los accesos quedan solo en tu máquina.")}
            </p>
          </div>
          <Button onClick={save} disabled={saving || !dirty}>
            <Save aria-hidden /> {saving ? tr("Guardando…") : tr("Guardar")}
          </Button>
        </header>

        {dirty ? (
          <section className="flex items-center gap-2 rounded border border-warn bg-warn-tint px-4 py-2.5 text-ui text-ink" role="status">
            <PauseCircle size={16} className="text-warn" aria-hidden />
            {tr("Hay cambios sin guardar. Guardá para que los agentes los reciban y para poder probar la conexión.")}
          </section>
        ) : null}

        {draft.mcp.length === 0 ? (
          <p className="rounded-container border border-line bg-panel p-4 text-ui text-ink-muted">
            {tr("Todavía no hay integraciones. Agregá una del catálogo de abajo.")}
          </p>
        ) : null}

        {draft.mcp.map((m) => (
          <ToolCard
            key={m.key}
            mcp={m}
            draft={draft}
            data={data}
            catalogItem={catalog.find((c) => c.name === m.name)}
            secretsState={secrets}
            connection={oauth[m.name]}
            onConnectionChanged={reloadConnections}
            dirty={dirty}
            onSecretSaved={async (name) => setSecrets((s) => [...s.filter((x) => x.name !== name), { name, set: true }])}
            update={update}
          />
        ))}

        <section className="rounded-container border border-line bg-panel">
          <header className="border-b border-line px-4 py-3">
            <h2 className="text-[15px] font-semibold text-ink">{tr("Agregar integración")}</h2>
          </header>
          {groups.map((g) => {
            const items = available.filter((c) => (c.category ?? "otras") === g.id);
            if (!items.length && g.id !== "otras") return null;
            return (
              <div key={g.id} className="flex flex-col gap-2 border-b border-line p-4 last:border-b-0">
                <div>
                  <h3 className="text-ui font-semibold text-ink">{g.title}</h3>
                  {g.hint ? <p className="text-meta text-ink-faint">{g.hint}</p> : null}
                </div>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {items.map((c) => (
                    <article key={c.name} className="flex flex-col gap-2 rounded border border-line p-3">
                      <div className="flex items-center gap-2">
                        <IntegrationIcon name={c.name} size={28} />
                        <h3 className="text-ui font-semibold text-ink">{c.title}</h3>
                      </div>
                      <p className="text-meta text-ink-muted">{c.description}</p>
                      <p className="text-meta text-ink-faint">
                        {c.flows
                          ? tr("Conectás uno o varios flujos; cada uno con su clave si la pide")
                          : c.login === "tool"
                          ? tr("Se conecta con tu cuenta, desde cada herramienta que la usa (una vez)")
                          : c.login && c.secrets.length
                          ? tr("Se conecta con tu cuenta (login); antes, una vez, los datos de tu cliente de Google")
                          : c.login
                            ? tr("Se conecta con tu cuenta (login), sin tokens")
                            : c.secrets.length
                              ? `Necesita: ${c.secrets.map((s) => s.name).join(", ")}`
                              : tr("No necesita tokens")}
                      </p>
                      <Button variant="secondary" size="sm" className="self-start" onClick={() => addFromCatalog(c)}>
                        <Plus aria-hidden /> {tr("Agregar")}
                      </Button>
                    </article>
                  ))}
                  {g.id === "otras" ? (
                    <article className="flex flex-col gap-2 rounded border border-dashed border-line-strong p-3">
                      <h3 className="text-ui font-semibold text-ink">{tr("Otra integración (MCP)")}</h3>
                      <p className="text-meta text-ink-muted">{tr("Cualquier servidor MCP: local (comando) o remoto (URL).")}</p>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="self-start"
                        onClick={() => update((d) => ({ ...d, mcp: [...d.mcp, { key: newKey(), name: "", kind: "command", command: "npx", args: "", url: "", env: [] }] }))}
                      >
                        <Plus aria-hidden /> {tr("Personalizada")}
                      </Button>
                    </article>
                  ) : null}
                </div>
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}

function ToolCard({
  mcp,
  draft,
  data,
  catalogItem,
  secretsState,
  connection,
  onConnectionChanged,
  dirty,
  onSecretSaved,
  update,
}: {
  mcp: McpDraft;
  draft: TeamDraft;
  data: TeamEditorData;
  catalogItem?: CatalogTool;
  secretsState: { name: string; set: boolean }[];
  connection?: OAuthState[string];
  onConnectionChanged: () => Promise<void>;
  dirty: boolean;
  onSecretSaved: (name: string) => Promise<void>;
  update: (fn: (d: TeamDraft) => TeamDraft) => void;
}) {
  const [test, setTest] = useState<{ state: "idle" | "running" | "ok" | "fail"; detail?: string; logins?: ToolLogin[] }>({ state: "idle" });
  const { openConsole } = useConsoles();
  const [connecting, setConnecting] = useState(false);
  // Desde opensoma el login se hace en el navegador del sistema: mientras tanto se espera a que quede conectado
  const [waitingBrowser, setWaitingBrowser] = useState(false);
  const title = catalogItem?.title ?? mcp.name;

  useEffect(() => {
    if (!waitingBrowser) return;
    if (connection?.connected) {
      setWaitingBrowser(false);
      setConnecting(false);
      toast.success(tr("{title} conectado. El acceso se renueva solo.", { title }));
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started > 15 * 60_000) {
        setWaitingBrowser(false);
        setConnecting(false);
      } else void onConnectionChanged();
    }, 2500);
    return () => clearInterval(timer);
  }, [waitingBrowser, connection?.connected]); // eslint-disable-line react-hooks/exhaustive-deps

  async function login() {
    setConnecting(true);
    const inStudio = typeof window !== "undefined" && Boolean(window.studio);
    try {
      const { authorizeUrl, waits } = await startToolLogin(mcp.name, inStudio);
      // waits: la vuelta no pasa por el panel (cliente propio, ej. Google): se abre aparte y se espera
      if (inStudio || waits) {
        // opensoma lo abre en el navegador del sistema (ahí están las sesiones de Google, Notion…);
        // al autorizar, el navegador muestra "volvé a opensoma" y acá se ve conectado solo
        window.open(authorizeUrl, "_blank");
        setWaitingBrowser(true);
        return;
      }
      // Se va al login del servicio; al autorizar vuelve a /integrations?conectado=<nombre>
      window.location.href = authorizeUrl;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setConnecting(false);
    }
  }

  function cancelWaiting() {
    setWaitingBrowser(false);
    setConnecting(false);
  }

  async function logout() {
    try {
      await disconnectTool(mcp.name);
      toast.success(tr("{title} desconectado", { title }));
      await onConnectionChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  }
  const [advanced, setAdvanced] = useState(!catalogItem);
  const setMcp = (patch: Partial<McpDraft>) =>
    update((d) => ({ ...d, mcp: d.mcp.map((x) => (x.key === mcp.key ? { ...x, ...patch } : x)) }));
  const users = draft.roles.filter((r) => r.mcp.includes(mcp.name));
  const tools = [...new Set(users.map((r) => r.tool))];
  // Claves de las variables y de la dirección (ej. Penpot: ?userToken=${PENPOT_MCP_KEY})
  const secretNames = [...new Set([...mcp.env.map((e) => e.v), mcp.url].flatMap((v) => [...v.matchAll(/\$\{([A-Z0-9_]+)\}/gi)].map((x) => x[1])))];
  const isSet = (n: string) => secretsState.find((s) => s.name === n)?.set ?? false;
  // Claves que pide el login (cliente OAuth propio, ej. Google)
  const loginSecrets = mcp.kind === "oauth" ? (catalogItem?.secrets ?? []) : [];

  async function runTest() {
    setTest({ state: "running" });
    try {
      const r = await testTool(mcp.name);
      // Con el login de cada herramienta (ej. Figma) se informa cuáles ya iniciaron sesión
      if (r.logins) setTest({ state: r.ok ? "ok" : "fail", detail: r.ok ? tr("todas las herramientas iniciaron sesión") : (r.error ?? tr("falló")), logins: r.logins });
      else setTest(r.ok ? { state: "ok", detail: tr("{length} funciones disponibles", { length: r.tools.length }) } : { state: "fail", detail: r.error ?? tr("falló") });
    } catch (err) {
      setTest({ state: "fail", detail: err instanceof Error ? err.message : String(err) });
    }
  }

  return (
    <section className="rounded-container border border-line bg-panel">
      <header className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <IntegrationIcon name={mcp.name} size={32} />
        <div className="min-w-0 flex-1">
          <h3 className="text-[15px] font-semibold text-ink">{catalogItem?.title ?? (mcp.name || tr("Nueva integración"))}</h3>
          {catalogItem ? <p className="text-meta text-ink-muted">{catalogItem.description}</p> : null}
        </div>
        <Button variant="secondary" size="sm" onClick={runTest} disabled={dirty || !mcp.name || test.state === "running"} title={dirty ? tr("Guardá primero") : undefined}>
          {test.state === "running" ? <Loader2 className="animate-spin" aria-hidden /> : <Plug aria-hidden />}
          {test.state === "running" ? tr("Probando…") : tr("Probar conexión")}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={tr("Quitar integración")}
          onClick={() =>
            update((d) => ({
              ...d,
              mcp: d.mcp.filter((x) => x.key !== mcp.key),
              roles: d.roles.map((r) => ({ ...r, mcp: r.mcp.filter((x) => x !== mcp.name) })),
            }))
          }
        >
          <Trash2 aria-hidden />
        </Button>
      </header>

      {test.state === "ok" || test.state === "fail" ? (
        <p className={cn("flex items-start gap-2 border-b border-line px-4 py-2 text-ui", test.state === "ok" ? "bg-ok-tint text-ok" : "bg-danger-tint text-danger")}>
          {test.state === "ok" ? <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden /> : <XCircle size={16} className="mt-0.5 shrink-0" aria-hidden />}
          <span>{test.state === "ok" ? `Conectada: ${test.detail}.` : `No conecta: ${test.detail}`}</span>
        </p>
      ) : test.state === "running" ? (
        <p className="border-b border-line px-4 py-2 text-meta text-ink-muted">
          {tr("Arrancando el servidor… la primera vez puede tardar un minuto mientras se descarga.")}
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-5 p-4 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h4 className="text-ui font-medium text-ink">{tr("¿Qué agentes la usan?")}</h4>
          <ul className="flex flex-col gap-1.5">
            {draft.roles.map((r) => (
              <li key={r.key}>
                <label className="flex items-center gap-2 text-ui text-ink">
                  <input
                    type="checkbox"
                    checked={r.mcp.includes(mcp.name)}
                    disabled={!mcp.name}
                    onChange={(e) =>
                      update((d) => ({
                        ...d,
                        roles: d.roles.map((x) =>
                          x.key === r.key ? { ...x, mcp: e.target.checked ? [...x.mcp, mcp.name] : x.mcp.filter((n) => n !== mcp.name) } : x,
                        ),
                      }))
                    }
                  />
                  <span className="w-28 truncate">{r.id}</span>
                  <ToolBadge tool={r.tool} />
                  {!data.available.tools[r.tool] ? <span className="text-[11px] text-danger">{tr("no instalado")}</span> : null}
                </label>
              </li>
            ))}
          </ul>
          {!draft.roles.length ? (
            <p className="text-meta text-ink-faint">{tr("Todavía no hay agentes. Queda lista para Armar con IA; cuando tengas equipo, elegís quién la usa en Equipos → Integraciones.")}</p>
          ) : tools.length ? (
            <p className="text-meta text-ink-faint">
              {tr("Se configura en")} {tools.map((t) => `${TOOL_NAMES[t] ?? t} (${WHERE[t]})`).join(", ")}.
            </p>
          ) : (
            <p className="text-meta text-warn">{tr("Ningún agente la usa todavía.")}</p>
          )}
        </div>

        <div className="flex flex-col gap-3">
          {mcp.kind === "tool" ? (
            <ToolLogins
              title={title}
              tools={tools}
              accepted={catalogItem?.loginTools ?? null}
              logins={test.logins}
              installed={data.available.tools}
              dirty={dirty}
              onConnect={(tool) => openConsole(tool as Tool, null, { login: mcp.name })}
            />
          ) : mcp.kind === "oauth" ? (
            <div className="flex flex-col gap-2">
              <h4 className="text-ui font-medium text-ink">{tr("Cuenta")}</h4>
              {connection?.connected ? (
                <div className="flex flex-wrap items-center gap-3 rounded border border-ok bg-ok-tint px-3 py-2">
                  <CheckCircle2 size={16} className="text-ok" aria-hidden />
                  <span className="min-w-0 flex-1 text-ui text-ink">
                    {tr("Conectado")}{connection.renewable ? " " + tr("· el acceso se renueva solo") : ""}
                  </span>
                  <Button variant="ghost" size="sm" onClick={logout}>
                    {tr("Desconectar")}
                  </Button>
                </div>
              ) : (
                <div className="flex flex-col gap-2 rounded border border-line px-3 py-3">
                  {loginSecrets.length ? (
                    <div className="flex flex-col gap-2">
                      <p className="text-ui text-ink-muted">
                        {tr("Primero, una sola vez, los datos de tu cliente de Google (sirven para todas las de Google). Cómo crearlo:")}{" "}
                        <code className="font-mono text-meta">docs/es/integraciones/google-cliente-oauth.md</code>.
                      </p>
                      {loginSecrets.map((s) => (
                        <div key={s.name} className="flex flex-col gap-1">
                          <SecretRow name={s.name} label={s.label ?? s.name} set={isSet(s.name)} onSaved={onSecretSaved} />
                          <p className="text-meta text-ink-faint">{s.help}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <p className="text-ui text-ink-muted">
                    {tr("Se abre el login de")} {title}{tr(": elegís la cuenta y qué puede hacer el equipo. Sin tokens a mano.")}
                  </p>
                  <Button className="self-start" onClick={login} disabled={dirty || connecting || !mcp.url || loginSecrets.some((s) => !isSet(s.name))}>
                    {connecting ? <Loader2 className="animate-spin" aria-hidden /> : <Plug aria-hidden />}
                    {tr("Conectar con")} {title}
                  </Button>
                  {waitingBrowser ? (
                    <p className="text-meta text-ink-muted">
                      {tr("Se abrió el login de")} {title} {tr("en tu navegador. Autorizá ahí y volvé: esto se actualiza solo.")}{" "}
                      <button type="button" className="underline hover:text-ink" onClick={cancelWaiting}>
                        {tr("Cancelar")}
                      </button>
                    </p>
                  ) : null}
                  {dirty ? <p className="text-meta text-warn">{tr("Guardá los cambios antes de conectar.")}</p> : null}
                </div>
              )}
              <p className="text-meta text-ink-faint">{tr("El acceso queda en .opensoma/oauth/ del proyecto: no se sube a git ni se escribe en la config de los agentes.")}</p>
            </div>
          ) : secretNames.length ? (
            <div className="flex flex-col gap-2">
              <h4 className="text-ui font-medium text-ink">{tr("Credenciales")}</h4>
              {secretNames.map((n) => (
                <div key={n} className="flex flex-col gap-1">
                  <SecretRow name={n} set={isSet(n)} onSaved={onSecretSaved} />
                  {catalogItem?.secrets.find((s) => s.name === n)?.help ? (
                    <p className="pl-[9.5rem] text-meta text-ink-faint">{catalogItem.secrets.find((s) => s.name === n)!.help}</p>
                  ) : null}
                </div>
              ))}
              <p className="text-meta text-ink-faint">{tr("Se guardan cifradas en tu usuario (Claves): no se suben a git ni se escriben en la config de los agentes.")}</p>
            </div>
          ) : (
            <p className="text-meta text-ink-muted">{catalogItem?.flows ? tr("La clave de cada flujo se carga abajo, en el flujo.") : tr("No necesita credenciales.")}</p>
          )}

          <button type="button" className="self-start text-meta text-accent hover:underline" onClick={() => setAdvanced((a) => !a)}>
            {advanced ? tr("Ocultar configuración técnica") : tr("Ver configuración técnica")}
          </button>
          {advanced ? (
            <div className="flex flex-col gap-2 rounded border border-line p-3">
              <div className="flex gap-2">
                <Input value={mcp.name} onChange={(e) => setMcp({ name: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") })} className="w-32 font-mono" placeholder={tr("nombre")} aria-label={tr("Nombre")} />
                <select
                  className="h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink"
                  value={mcp.kind}
                  onChange={(e) => setMcp({ kind: e.target.value as McpDraft["kind"] })}
                  aria-label={tr("Tipo")}
                >
                  <option value="command">{tr("Local (comando)")}</option>
                  <option value="url">{tr("Remoto con token")}</option>
                  <option value="oauth">{tr("Remoto con login (OAuth)")}</option>
                  <option value="tool">{tr("Remoto con el login de cada herramienta")}</option>
                </select>
              </div>
              {mcp.kind === "command" ? (
                <div className="flex gap-2">
                  <Input value={mcp.command} onChange={(e) => setMcp({ command: e.target.value })} className="w-24 font-mono" aria-label={tr("Comando")} />
                  <Input value={mcp.args} onChange={(e) => setMcp({ args: e.target.value })} className="font-mono" aria-label={tr("Argumentos")} />
                </div>
              ) : (
                <Input value={mcp.url} onChange={(e) => setMcp({ url: e.target.value })} className="font-mono" placeholder="https://…/mcp" aria-label={"URL"} />
              )}
              {mcp.kind === "oauth" || mcp.kind === "tool" ? (
                <p className="text-meta text-ink-faint">{tr("Con login no hacen falta variables: el acceso se obtiene al conectar.")}</p>
              ) : (
                <>
                  {mcp.env.map((e, i) => (
                    <div key={i} className="flex gap-2">
                      <Input value={e.k} onChange={(ev) => setMcp({ env: mcp.env.map((x, j) => (j === i ? { ...x, k: ev.target.value } : x)) })} className="w-40 font-mono" placeholder={"VARIABLE"} aria-label={tr("Variable")} />
                      <Input value={e.v} onChange={(ev) => setMcp({ env: mcp.env.map((x, j) => (j === i ? { ...x, v: ev.target.value } : x)) })} className="font-mono" placeholder="${SECRETO}" aria-label={tr("Valor")} />
                    </div>
                  ))}
                  <button type="button" className="self-start text-meta text-accent hover:underline" onClick={() => setMcp({ env: [...mcp.env, { k: "", v: "" }] })}>
                    {tr("+ variable")} {mcp.kind === "url" ? tr("de encabezado") : tr("de entorno")}
                  </button>
                  <p className="text-meta text-ink-faint">{tr("Usá")} {"${NOMBRE}"} {tr("para valores secretos: se cargan en Credenciales.")}</p>
                </>
              )}
            </div>
          ) : null}
        </div>
      </div>
      {catalogItem?.flows ? (
        <div className="border-t border-line p-4">
          <FlowsEditor />
        </div>
      ) : null}
    </section>
  );
}

const LOGIN_TEXT: Record<ToolLogin["status"], string> = {
  connected: tr("Conectada"),
  login: tr("Falta iniciar sesión"),
  unknown: tr("No se pudo saber"),
  missing: tr("No está instalada"),
  unsupported: tr("No la acepta el servicio"),
};

/**
 * Integraciones que no aceptan el login de opensoma (ej. Figma): cada herramienta que la usa inicia sesión una vez con
 * su propio login. "Conectar" abre ese login en una consola (en opensoma, en Consolas; sin opensoma, en una terminal).
 */
function ToolLogins({
  title,
  tools,
  accepted,
  logins,
  installed,
  dirty,
  onConnect,
}: {
  title: string;
  tools: ToolId[];
  accepted: string[] | null;
  logins?: ToolLogin[];
  installed: Record<string, boolean>;
  dirty: boolean;
  onConnect: (tool: ToolId) => void;
}) {
  const names = (list: string[]) => list.map((t) => TOOL_NAMES[t] ?? t).join(", ");
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-ui font-medium text-ink">{tr("Cuenta")}</h4>
      <div className="flex flex-col gap-2 rounded border border-line px-3 py-3">
        <p className="text-ui text-ink-muted">
          {title} {tr("no deja que opensoma se conecte por vos: cada herramienta que la usa inicia sesión una vez con tu cuenta (se abre el navegador).")}{accepted ? ` Acepta: ${names(accepted)}.` : ""}
        </p>
        {tools.length ? (
          <ul className="flex flex-col gap-1.5">
            {tools.map((tool) => {
              const ok = !accepted || accepted.includes(tool);
              const st = logins?.find((l) => l.tool === tool);
              return (
                <li key={tool} className="flex flex-wrap items-center gap-2">
                  <ToolBadge tool={tool} />
                  {st ? (
                    <span className={cn("text-meta", st.status === "connected" ? "text-ok" : st.status === "unknown" ? "text-ink-muted" : "text-warn")}>
                      {LOGIN_TEXT[st.status]}
                    </span>
                  ) : null}
                  {ok ? (
                    <Button variant="secondary" size="sm" className="ml-auto" disabled={dirty || !installed[tool]} onClick={() => onConnect(tool)}>
                      <Plug aria-hidden /> {st?.status === "connected" ? tr("Volver a conectar") : tr("Conectar")}
                    </Button>
                  ) : (
                    <span className="text-meta text-warn">
                      {title} {tr("no acepta")} {TOOL_NAMES[tool] ?? tool}{tr(": cambiá la herramienta de esos roles a")} {names(accepted ?? [])}.
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-meta text-warn">{tr("Tildá los agentes que la usan para ver con qué herramientas conectarla.")}</p>
        )}
        <p className="text-meta text-ink-faint">{tr("Después de iniciar sesión, tocá Probar conexión para ver qué herramientas ya quedaron conectadas.")}</p>
        {dirty ? <p className="text-meta text-warn">{tr("Guardá los cambios antes de conectar.")}</p> : null}
      </div>
      <p className="text-meta text-ink-faint">{tr("El acceso queda guardado en cada herramienta, en tu PC: no en el proyecto ni en git.")}</p>
    </div>
  );
}
