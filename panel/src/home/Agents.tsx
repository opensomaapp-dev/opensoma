import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";
import { Card, Faint, SectionTitle, Segmented, ToolLogo, pressable } from "./ui";
import { studio, type AgentState, type Prefs, type Tool } from "./studio";

/**
 * Los agentes que soporta opensoma: todo el catálogo del motor (no solo lo instalado en esta PC). Las instaladas y con
 * sesión se pueden elegir como agente por defecto (con su modelo), salvo las de solo consola (no corren sin
 * intervención) y Ollama (es para roles del equipo, no para chatear). Las que no están instaladas se ven apagadas y
 * muestran cómo instalarlas.
 */

const EMPTY: Prefs = {
  defaultTool: null,
  defaultModel: null,
  estado: {},
  detalle: {},
};

/** El estado de cada herramienta en esta PC y la elegida por defecto. */
export function useAgents() {
  const [prefs, setPrefs] = useState<Prefs>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [checking, setChecking] = useState(false);
  const guard = useRef({ busy: false, at: 0, loaded: false });

  // Iniciar sesión o cambiar de cuenta en una herramienta pasa por fuera de opensoma (en una terminal y el navegador):
  // no hay aviso. Por eso se revisa de nuevo cada vez que la persona vuelve a esta ventana, y con el botón.
  // Revisar tarda (~20 s) y lanza cada herramienta: de a una por vez y no más seguido que cada 20 s.
  const refresh = useCallback((now = false) => {
    const g = guard.current;
    if (g.busy || !g.loaded || (!now && Date.now() - g.at < 20_000)) return;
    g.busy = true;
    setChecking(true);
    studio
      ?.agentesEstado(true)
      .then(setPrefs)
      .catch(() => {})
      .finally(() => {
        g.busy = false;
        g.at = Date.now();
        setChecking(false);
      });
  }, []);

  useEffect(() => {
    // El estado de cada herramienta tarda un poco (se le pregunta a cada una): primero lo recordado, al instante…
    studio
      ?.agentesEstado()
      .then((r) => {
        setPrefs(r);
        setLoaded(true);
        guard.current.loaded = true;
        // …y enseguida una revisión nueva: lo recordado puede ser de antes de iniciar sesión en una herramienta
        refresh();
      })
      .catch(() => {});
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);

  const setDefault = useCallback(async (tool: string | null, model: string | null) => {
    const r = await studio?.agenteDefecto(tool, model);
    setPrefs((p) => ({ ...p, ...r }));
  }, []);
  return { prefs, loaded, checking, refresh, setDefault };
}
export type AgentsState = ReturnType<typeof useAgents>;

const groups = (): [Tool["tipo"], string, string][] => [
  ["verificado", tr("Probados"), tr("Adaptador propio, probado en sesiones reales.")],
  ["experimental", tr("Experimentales"), tr("Armados según la documentación de cada herramienta: corren en sesiones, pero todavía sin probar en opensoma.")],
  ["consola", tr("Solo consola"), tr("No tienen un modo para trabajar sin intervención: se usan desde Consolas, no como rol de una sesión.")],
];
const stateText = (st: AgentState | undefined) =>
  st
    ? {
        lista: tr("Lista"),
        "sin-sesion": tr("Sin sesión iniciada"),
        "no-instalada": tr("No instalada"),
      }[st]
    : "";
const selectable = (t: Tool) => t.tipo !== "consola" && t.id !== "ollama";
type Filter = "todos" | "instalados" | Tool["tipo"];

/** El modelo del agente por defecto: los que ofrece la herramienta, por grupo. */
function ModelSelect({ tool, model, onChange }: { tool: string; model: string | null; onChange: (m: string | null) => void }) {
  const [models, setModels] = useState<{ id: string; label: string; group: string }[] | null>(null);
  useEffect(() => {
    let alive = true;
    studio
      ?.modelos(tool)
      .then((r) => alive && setModels(r.models ?? []))
      .catch(() => alive && setModels([]));
    return () => {
      alive = false;
    };
  }, [tool]);
  const byGroup = new Map<string, { id: string; label: string }[]>();
  for (const m of models ?? []) byGroup.set(m.group, [...(byGroup.get(m.group) ?? []), m]);
  return (
    <select className="h-control max-w-72 rounded border border-line-strong bg-surface px-2 text-ui text-ink" value={model ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{tr("Automático (el de la herramienta)")}</option>
      {models === null ? <option disabled>{tr("Buscando modelos…")}</option> : null}
      {[...byGroup].map(([g, list]) => (
        <optgroup key={g} label={g}>
          {list.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </optgroup>
      ))}
      {/* El elegido antes, aunque la herramienta ya no lo liste */}
      {model && models && !models.some((m) => m.id === model) ? <option value={model}>{model}</option> : null}
    </select>
  );
}

/** La ficha de una herramienta que no se puede elegir (no instalada, sin sesión o de solo consola): qué hacer. */
function ToolSheet({ t, prefs, onClose }: { t: Tool; prefs: Prefs; onClose: () => void }) {
  const st = prefs.estado[t.id];
  const [copied, setCopied] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), [t.id]);
  const account = st !== "no-instalada" ? prefs.cuenta?.[t.id] : undefined;
  const lines: [string, string, boolean?][] = [];
  if (account) lines.push([tr("Cuenta"), account]);
  if (t.id === "ollama") lines.push([tr("Para qué"), tr("Trabaja como herramienta de los roles del equipo (modelos locales); no se usa por defecto.")]);
  else if (st === "no-instalada") lines.push([tr("Estado"), tr("No está instalada en esta PC.")]);
  else if (st === "sin-sesion") lines.push([tr("Estado"), prefs.detalle?.[t.id] || tr("Sin sesión iniciada.")]);
  else if (t.tipo === "consola") lines.push([tr("Estado"), tr("Instalada. Se usa desde Consolas (en el panel), no como agente por defecto.")]);
  // Cómo instalarla: es de la herramienta, no de opensoma. Si es una dirección no se copia: se lee
  if (st === "no-instalada") lines.push([tr("Instalar"), t.instalar, !/^https?:/.test(t.instalar)]);
  if (st !== "lista") lines.push([tr("Sesión"), t.login]);
  if (t.nota) lines.push([tr("Importante"), t.nota]);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(tr("Copiado"));
    } catch {
      setCopied(tr("No se pudo"));
    }
  };
  return (
    <Card ref={ref} className="mb-4">
      <div className="mb-3 flex items-center gap-3">
        <ToolLogo tool={t} size={32} />
        <div className="min-w-0 flex-1">
          <div className="text-ui font-semibold text-ink">{t.nombre}</div>
          <Faint>
            {t.de} ·{" "}
            {groups()
              .find((g) => g[0] === t.tipo)?.[1]
              .toLowerCase()}
          </Faint>
        </div>
        <Button variant="secondary" size="sm" onClick={onClose}>
          {tr("Cerrar")}
        </Button>
      </div>
      <div className="grid gap-2 text-ui">
        {lines.map(([label, text, canCopy]) => (
          <div key={label} className="grid grid-cols-[110px_1fr_auto] items-start gap-3">
            <span className="text-ink-faint">{label}</span>
            {canCopy ? <code className="rounded bg-surface-sunk px-2 py-1 font-mono text-meta break-all text-ink">{text}</code> : <span className="break-words text-ink">{text}</span>}
            {canCopy ? (
              <Button variant="secondary" size="sm" onClick={() => copy(text)}>
                {copied || tr("Copiar")}
              </Button>
            ) : (
              <span />
            )}
          </div>
        ))}
      </div>
      <a href={t.docs} target="_blank" rel="noopener" className="mt-3 inline-block text-ui text-accent hover:underline">
        {tr("Documentación de la herramienta ↗")}
      </a>
    </Card>
  );
}

export function Agents({ tools, agents }: { tools: Tool[]; agents: AgentsState }) {
  const { prefs, loaded, checking, refresh, setDefault } = agents;
  const [filter, setFilter] = useState<Filter>("todos");
  const [sheet, setSheet] = useState<string | null>(null);
  const installed = (t: Tool) => t.id === "ollama" || Boolean(prefs.estado[t.id] && prefs.estado[t.id] !== "no-instalada");
  const passes = (t: Tool) => filter === "todos" || (filter === "instalados" ? installed(t) : t.tipo === filter);
  const count = tools.filter((t) => t.id !== "ollama" && installed(t)).length;
  const defaultTool = tools.find((t) => t.id === prefs.defaultTool);
  const sheetTool = tools.find((t) => t.id === sheet);

  function choose(t: Tool) {
    if (!loaded) return;
    if (!selectable(t) || prefs.estado[t.id] !== "lista") return setSheet(t.id);
    setSheet(null);
    setDefault(t.id, null);
  }
  return (
    <>
      <SectionTitle
        title={tr("Agentes que soporta opensoma")}
        right={
          <>
            {loaded ? (
              <span className="text-meta text-ink-faint">
                {tr("{n} de {total} instaladas en esta PC", {
                  n: count,
                  total: tools.length - 1,
                })}
              </span>
            ) : null}
            <Button variant="secondary" size="sm" disabled={checking || !loaded} title={tr("Vuelve a revisar qué herramientas están instaladas y con qué cuenta está cada una")} onClick={() => refresh(true)}>
              {checking ? tr("Revisando…") : tr("Actualizar")}
            </Button>
          </>
        }
      />
      <p className="mb-3 text-ui text-ink-muted">
        {tr("Cada rol del equipo trabaja en una de estas herramientas. Si a una se le acaba el plan, el paso sigue en otra.")} <strong className="text-ink">{tr("Tocá una de las instaladas para usarla por defecto")}</strong>
        {tr(": con ella trabajan el arquitecto y los chats cuando no elegís otra. Las apagadas no están en esta PC: tocalas para ver cómo instalarlas.")}
      </p>
      {prefs.defaultTool ? (
        <Card className="mb-3 flex flex-wrap items-center gap-3 py-2.5 text-ui text-ink">
          <span>
            {tr("Agente por defecto:")} <strong>{defaultTool?.nombre ?? prefs.defaultTool}</strong>
          </span>
          <label className="flex items-center gap-2 text-ink-muted">
            {tr("Modelo")}
            <ModelSelect key={prefs.defaultTool} tool={prefs.defaultTool} model={prefs.defaultModel} onChange={(m) => setDefault(prefs.defaultTool, m)} />
          </label>
          <Button variant="secondary" size="sm" className="ml-auto" onClick={() => setDefault(null, null)}>
            {tr("Quitar")}
          </Button>
        </Card>
      ) : null}
      <div className="mb-4">
        <Segmented
          small
          label={tr("Agentes que soporta opensoma")}
          value={filter}
          onChange={setFilter}
          options={[
            ["todos", tr("Todos")],
            ["instalados", tr("Instalados")],
            ["verificado", tr("Probados")],
            ["experimental", tr("Experimentales")],
            ["consola", tr("Solo consola")],
          ]}
        />
      </div>
      {sheetTool ? <ToolSheet t={sheetTool} prefs={prefs} onClose={() => setSheet(null)} /> : null}
      {groups().map(([kind, title, explains]) => {
        // Un grupo sin nada que mostrar con el filtro elegido no deja su título suelto
        const list = tools.filter((t) => t.tipo === kind && passes(t));
        if (!list.length) return null;
        return (
          <section key={kind} className="mb-5">
            <h3 title={explains} className="mb-2 text-[11px] font-semibold tracking-wide text-ink-faint uppercase">
              {title}
            </h3>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-2.5">
              {list.map((t) => {
                const st = prefs.estado[t.id];
                const isDefault = t.id === prefs.defaultTool;
                const off = loaded && !installed(t);
                const account = loaded && st && st !== "no-instalada" ? (prefs.cuenta?.[t.id] ?? "") : "";
                const status = !loaded ? tr("Revisando…") : isDefault ? tr("✓ Por defecto") : t.id === "ollama" ? tr("Para roles del equipo") : st === "lista" && t.tipo === "consola" ? tr("Instalada · desde Consolas") : stateText(st);
                return (
                  <li
                    key={t.id}
                    title={[`${t.nombre} · ${t.de}`, account && tr("Cuenta: {account}", { account }), prefs.detalle?.[t.id], t.nota].filter(Boolean).join("\n")}
                    className={cn("flex cursor-pointer items-center gap-3 rounded-lg border border-line bg-panel p-3 hover:bg-surface-hover", isDefault && "border-accent ring-1 ring-accent", off && "opacity-45")}
                    {...pressable(() => choose(t))}
                  >
                    <ToolLogo tool={t} size={28} />
                    <div className="min-w-0">
                      <div className="truncate text-ui font-semibold text-ink">{t.nombre}</div>
                      <div className="truncate text-meta text-ink-faint">{t.de}</div>
                      <div className={cn("truncate text-meta", isDefault ? "font-semibold text-accent" : !off && st === "sin-sesion" ? "text-warn" : "text-ink-muted")}>{status}</div>
                      {account ? <div className="truncate text-meta text-ink-faint">{account}</div> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}
