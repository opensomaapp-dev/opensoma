import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Pager, usePaged } from "@/components/ui/pager";
import { cn } from "@/lib/utils";
import { intlLocale, tr } from "@/i18n/text";
import { change, pathKey, sum, toggle, tokenParts, type Board, type Tone, type View } from "./data";
import { amount, clock, compact, creditText, decimal, duration, listText, percent, relative, whole } from "./format";
import { Bar, BoardLogo, Card, CardTitle, Chip, Delta, Dot, Faint, Pill, Segmented, pressable } from "./ui";
import { studio, type Attention as AttentionItem, type Floor, type FloorItem, type Plans as PlansData, type Prefs, type Recent } from "./studio";

type SetView = (changes: Partial<View>) => void;

// ── Filtros: período, proyectos y herramientas (se combinan; vacío = todos) ──
export function Filters({ b, setView }: { b: Board; setView: SetView }) {
  const { view } = b;
  const tools = [...new Set(b.allRows.map((f) => f.t))].sort((x, y) => b.toolName(x).localeCompare(b.toolName(y)));
  const label = "text-[11px] font-semibold tracking-wide text-ink-faint uppercase";
  return (
    <Card aria-label={tr("Filtros del tablero")} className="flex flex-wrap items-center gap-x-6 gap-y-3">
      <div className="flex items-center gap-3">
        <span className={label}>{tr("Período")}</span>
        <Segmented
          label={tr("Período")}
          value={view.periodo}
          onChange={(periodo) => setView({ periodo })}
          options={[
            ["7", tr("7 días")],
            ["30", tr("30 días")],
            ["90", tr("90 días")],
            ["todo", tr("Todo")],
          ]}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={label}>{tr("Proyectos")}</span>
        {b.recents
          .filter((r) => r.initialized)
          .map((r) => (
            <Chip key={r.path} title={r.path} on={view.proyectos.includes(pathKey(r.path))} onClick={() => setView({ proyectos: toggle(view.proyectos, pathKey(r.path)) })}>
              <Dot color={b.colorOf(r)} />
              {r.name}
            </Chip>
          ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={label}>{tr("Herramientas")}</span>
        {tools.map((t) => (
          <Chip key={t} on={view.herramientas.includes(t)} onClick={() => setView({ herramientas: toggle(view.herramientas, t) })}>
            <BoardLogo b={b} id={t} size={14} />
            {b.toolName(t)}
          </Chip>
        ))}
        {tools.length ? null : <span className="text-meta text-ink-faint">{b.loaded ? tr("sin consumo todavía") : "…"}</span>}
      </div>
      {view.proyectos.length || view.herramientas.length ? (
        <Button variant="secondary" size="sm" className="ml-auto" onClick={() => setView({ proyectos: [], herramientas: [] })}>
          {tr("Limpiar filtros")}
        </Button>
      ) : null}
    </Card>
  );
}

/** El período y los filtros elegidos, para el subtítulo de cada tarjeta: «Tokens · últimos 30 días · 2 proyectos». */
export function periodLine(b: Board, lead: string) {
  const extra = [
    b.view.proyectos.length
      ? tr("{n, plural, one {# proyecto} other {# proyectos}}", {
          n: b.view.proyectos.length,
        })
      : null,
    b.view.herramientas.length ? b.view.herramientas.map(b.toolName).join(", ") : null,
  ].filter(Boolean);
  return [lead, b.periodText, ...extra].join(" · ");
}

// ── Todos los proyectos de un vistazo ────────────────────────────────────────
function Kpi({ b, label, value, hint, delta, children }: { b: Board; label: string; value: string; hint: string; delta?: ReactNode; children?: ReactNode }) {
  return (
    <div className={cn("min-w-0 border-line px-5 py-4 not-last:border-r max-lg:not-last:border-r-0 max-lg:border-b", !b.loaded && "opacity-60")}>
      <div className="text-[11px] font-semibold tracking-wide text-ink-faint uppercase">
        {label}
        {b.loaded ? delta : null}
      </div>
      <div className="mt-1 truncate text-[26px] leading-tight font-semibold text-ink tabular-nums" title={value}>
        {b.loaded ? value : "—"}
      </div>
      <div className="mt-0.5 text-meta text-ink-muted">{b.loaded ? hint : tr("calculando…")}</div>
      {b.loaded ? children : null}
    </div>
  );
}

export function Kpis({ b }: { b: Board }) {
  const s = sum(b.rows());
  const from = b.days[0];
  const runs = b.projects.flatMap((r) => b.overviewOf(r)?.runs ?? []);
  // Sesiones y tareas: las que arrancaron en el período (no dependen de la herramienta)
  const inPeriod = runs.filter((x) => x.day && x.day >= from);
  const done = inPeriod.reduce((a, x) => a + x.tasksDone, 0);
  const total = inPeriod.reduce((a, x) => a + x.tasksTotal, 0);
  const active = runs.filter((x) => x.active).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  // El período anterior del mismo largo, con los mismos filtros
  const prev = b.prevDays;
  const p = prev ? sum(b.rowsBetween(prev)) : null;
  const sessionsBefore = prev ? runs.filter((x) => x.day && x.day >= prev[0] && x.day <= prev[prev.length - 1]).length : null;
  const compare = Boolean(p && (p.calls || sessionsBefore));
  return (
    <section aria-label={tr("Resumen de los proyectos")} className="grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-panel md:grid-cols-3 lg:grid-cols-6">
      <Kpi
        b={b}
        label={tr("Proyectos")}
        value={whole(b.projects.length)}
        hint={tr("{n} con equipo", {
          n: b.projects.filter((r) => r.hasTeam).length,
        })}
      />
      <Kpi
        b={b}
        label={tr("Sesiones · {period}", { period: b.periodShort })}
        value={whole(inPeriod.length)}
        hint={active ? tr("{n} trabajando ahora", { n: active }) : tr("ninguna trabajando ahora")}
        delta={compare ? <Delta change={change(b, inPeriod.length, sessionsBefore)} /> : null}
      />
      <Kpi b={b} label={tr("Tareas hechas")} value={total ? `${pct}%` : "—"} hint={tr("{a} de {b}", { a: whole(done), b: whole(total) })}>
        {total ? <Bar className="mt-2" parts={[[pct, "var(--ok)"]]} /> : null}
      </Kpi>
      <Kpi b={b} label={tr("Tokens · {period}", { period: b.periodShort })} value={compact(s.tok)} hint={tr("{n} llamadas a la IA", { n: whole(s.calls) })} delta={compare ? <Delta change={change(b, s.tok, p!.tok)} /> : null} />
      <Kpi b={b} label={tr("Tiempo de IA · {period}", { period: b.periodShort })} value={duration(s.ms)} hint={tr("lo que trabajaron los agentes")} delta={compare ? <Delta change={change(b, s.ms, p!.ms)} /> : null} />
      <Kpi
        b={b}
        label={tr("Llamadas con error")}
        value={whole(s.fail)}
        hint={
          s.calls
            ? tr("{pct}% del total", {
                pct: percent((s.fail / s.calls) * 100).replace("%", ""),
              })
            : tr("sin llamadas")
        }
        delta={
          compare && s.calls && p!.calls ? (
            <Delta
              change={change(b, s.fail / s.calls, p!.fail / p!.calls, {
                better: "baja",
                points: true,
              })}
            />
          ) : null
        }
      />
    </section>
  );
}

// ── Las filas de «tu atención» y de «otros pisos» ────────────────────────────
function Line({ pill, title, detail, when, action, hint }: { pill: [string, Tone]; title: ReactNode; detail?: ReactNode; when?: string; action?: () => void; hint?: string }) {
  return (
    <li title={hint} className={cn("flex items-start gap-3 border-t border-line px-1 py-2.5 first:border-t-0", action && "cursor-pointer rounded hover:bg-surface-hover")} {...(action ? pressable(action) : {})}>
      <Pill tone={pill[1]}>{pill[0]}</Pill>
      <div className="min-w-0 flex-1">
        <div className="truncate text-ui text-ink">{title}</div>
        {detail ? <div className="mt-0.5 text-meta text-ink-muted">{detail}</div> : null}
      </div>
      {when ? <span className="shrink-0 text-meta text-ink-faint">{when}</span> : null}
    </li>
  );
}

// ── Lo que necesita tu atención (de todos los proyectos) ─────────────────────
// Lo arma el motor por proyecto (projects-overview.mjs → attention); acá se juntan, con los filtros de proyecto
// Quién trabaja en una sesión de otra PC, por su rol y sin repetir (dos réplicas del mismo rol se nombran una vez).
// Llega como objetos (rol, herramienta, tarea); se aceptan también nombres sueltos, de una versión anterior
const who = (ws?: ({ role?: string } | string)[]) => [...new Set((ws ?? []).map((w) => (typeof w === "string" ? w : w?.role)).filter((r): r is string => typeof r === "string" && r !== ""))];

const attentionKind = (kind: string): [string, Tone, (n: number) => string] =>
  (
    ({
      aprobacion: [tr("Aprobación"), "alerta", (n) => tr("{n, plural, one {# aprobación} other {# aprobaciones}}", { n })],
      consulta: [tr("Consulta"), "trabaja", (n) => tr("{n, plural, one {# consulta} other {# consultas}}", { n })],
      frenada: [tr("Frenada"), "mal", (n) => tr("{n, plural, one {# frenada} other {# frenadas}}", { n })],
      consumo: [
        tr("Consumo alto"),
        "mal",
        (n) =>
          tr("{n, plural, one {# consumo alto} other {# consumos altos}}", {
            n,
          }),
      ],
    }) as Record<string, [string, Tone, (n: number) => string]>
  )[kind] ?? [kind, "neutro", (n) => String(n)];

export function Attention({ b }: { b: Board }) {
  const items: (AttentionItem & { r: Recent })[] = b.projects.flatMap((r) => (b.overviewOf(r)?.attention ?? []).map((a) => ({ ...a, r }))).sort((x, y) => String(y.at).localeCompare(String(x.at)));
  const { rows, pager } = usePaged(items, 6);
  if (!items.length) return null;
  const kinds = [...new Set(items.map((a) => a.kind))];
  return (
    <Card aria-label={tr("Lo que necesita tu atención")}>
      <CardTitle
        title={tr("Lo que necesita tu atención")}
        sub={tr("De todos los proyectos. Tocá uno para ir a esa sesión.")}
        right={<span className="text-meta text-ink-faint">{kinds.map((k) => attentionKind(k)[2](items.filter((a) => a.kind === k).length)).join(" · ")}</span>}
      />
      <ul>
        {rows.map((a, i) => {
          const [text, tone] = attentionKind(a.kind);
          return (
            <Line
              key={`${a.run}${i}`}
              pill={[text, tone]}
              hint={tr("Abrir la sesión en {project}", { project: a.r.name })}
              action={() => studio?.open(a.r.path, `/sessions/${a.run}`)}
              when={relative(a.at)}
              detail={a.text}
              title={
                <>
                  <Dot color={b.colorOf(a.r)} className="mr-1.5" />
                  <strong>{a.r.name}</strong> · {a.title}
                </>
              }
            />
          );
        })}
      </ul>
      <Pager {...pager} className="mt-2" />
    </Card>
  );
}

// ── Otros pisos: las demás PCs de la cuenta (solo mirar) ─────────────────────
// opensoma las lee por el puente, como el celular. Tocar una sesión la abre en la Oficina de un proyecto de esta PC
// (?piso=<pc>&proyecto=<id>&run=<id>): la Oficina necesita un panel abierto.
type FloorData = { p: Floor; items: FloorItem[] | null; error?: string | null };

export function Floors({ recents }: { recents: Recent[] }) {
  const [state, setState] = useState<{
    account?: string;
    error?: string;
    floors: FloorData[];
  } | null>(null);

  useEffect(() => {
    if (!studio?.pisos) return;
    let timer: ReturnType<typeof setTimeout>;
    let alive = true;
    async function load() {
      const r = await studio!.pisos!.lista().catch(() => null);
      // Lo de cada PC conectada: el mismo resumen de proyectos de su inicio
      const floors = await Promise.all(
        (r?.pisos ?? []).map(async (p): Promise<FloorData> => {
          if (!p.enLinea) return { p, items: null };
          try {
            const res = await studio!.pisos!.pedir(p.id, "/api/mobile/summary");
            return {
              p,
              items: res.status === 200 ? (res.body?.items ?? []) : null,
              error: res.status === 200 ? null : res.body?.error,
            };
          } catch (e) {
            return {
              p,
              items: null,
              error: String((e as Error)?.message ?? e),
            };
          }
        }),
      );
      if (!alive) return;
      setState({ account: r?.cuenta, error: r?.error, floors });
      // Más seguido mientras alguna trabaja; con la ventana oculta, se reintenta al rato
      const wait = floors.some((f) => f.items?.some((o) => o.current?.length)) ? 20_000 : 60_000;
      const tick = () => (document.hidden ? (timer = setTimeout(tick, wait)) : load());
      timer = setTimeout(tick, wait);
    }
    load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  if (!studio?.pisos || !state) return null;
  const base = recents.find((x) => x.initialized);
  const working = state.floors.reduce((a, f) => a + (f.items ?? []).reduce((n, o) => n + (o.current?.length ?? 0), 0), 0);
  // Sin otras PCs, la tarjeta igual se ve y dice cómo vincularlas: si no, nada indica dónde se hace
  const how = state.account
    ? tr("Entraste como {account}. En tus otras PCs abrí opensoma, un proyecto → Configuración → Mobile → «Tu cuenta de opensoma» y entrá con el mismo email: aparecen acá.", { account: state.account })
    : tr("Para mirar las sesiones de tus otras PCs, entrá con el mismo email en cada una: abrí un proyecto → Configuración → Mobile → «Tu cuenta de opensoma».");
  const count = !state.floors.length
    ? state.error
      ? tr("No se pudieron leer")
      : tr("Ninguna vinculada")
    : `${tr("{n, plural, one {# PC} other {# PCs}}", { n: state.floors.length })}${working ? ` · ${tr("{n, plural, one {# sesión trabajando} other {# sesiones trabajando}}", { n: working })}` : ""}`;
  return (
    <Card aria-label={tr("Otros pisos")}>
      <CardTitle title={tr("Otros pisos")} sub={tr("Las otras PCs de tu cuenta de opensoma. Tocá una sesión para mirarla en la Oficina (solo mirar).")} right={<span className="text-meta text-ink-faint">{count}</span>} />
      {!state.floors.length ? (
        <Faint>{state.error ?? how}</Faint>
      ) : (
        <ul>
          {state.floors.flatMap(({ p, items, error }) => {
            const sessions = (items ?? []).flatMap((o) => (o.current ?? []).map((c) => ({ o, c })));
            const pill: [string, Tone] = !p.enLinea ? [tr("Sin conexión"), "neutro"] : sessions.length ? [tr("{n} trabajando", { n: sessions.length }), "trabaja"] : [tr("En línea"), "ok"];
            return [
              <Line
                key={p.id}
                pill={pill}
                title={
                  <>
                    <strong>{p.nombre}</strong>
                    {p.proyecto ? ` · ${p.proyecto}` : ""}
                  </>
                }
                detail={error ?? (!sessions.length && p.enLinea ? tr("Ninguna sesión trabajando ahora") : null)}
              />,
              ...sessions.map(({ o, c }) => {
                const pct = c.tasksTotal ? Math.round((c.tasksDone / c.tasksTotal) * 100) : 0;
                return (
                  <Line
                    key={`${p.id}|${o.id}|${c.id}`}
                    pill={c.status === "waiting_approval" ? [tr("Espera aprobación"), "alerta"] : [tr("Trabajando"), "trabaja"]}
                    hint={base ? tr("Mirar esta sesión en la Oficina") : tr("Abrí un proyecto en esta PC para ver la Oficina")}
                    action={() => base && studio?.open(base.path, `/office?piso=${encodeURIComponent(p.id)}&proyecto=${encodeURIComponent(o.id)}&run=${encodeURIComponent(c.id)}`)}
                    when={relative(c.startedAt)}
                    title={
                      <>
                        <strong>{o.name}</strong> · {c.title}
                      </>
                    }
                    detail={`${c.tasksTotal ? tr("{a} de {b} tareas ({pct}%)", { a: c.tasksDone, b: c.tasksTotal, pct }) : tr("Planificando")}${who(c.working).length ? ` · ${tr("trabajan {who}", { who: listText(who(c.working)) })}` : ""}`}
                  />
                );
              }),
            ];
          })}
        </ul>
      )}
    </Card>
  );
}

// ── Uso de los planes (de la persona, no de un proyecto: va en el inicio) ────
const planWindow = (name: string) => ({ five_hour: tr("5 horas"), seven_day: tr("Semana") })[name] ?? name;

export function Plans({ b, plans, prefs }: { b: Board; plans: PlansData | null; prefs: Prefs }) {
  const usage = plans?.usage ?? {};
  const exhausted = plans?.exhausted ?? {};
  // Las instaladas que informan algo (Ollama es local: no tiene plan)
  const tools = Object.keys({ ...usage, ...exhausted }).filter((t) => t !== "ollama" && prefs.estado?.[t] !== "no-instalada");
  const withData = tools.filter((t) => exhausted[t] || Object.values(usage[t]?.windows ?? {}).some((w) => w.usedPercent !== null || w.renewed) || usage[t]?.monthCredits);
  if (!withData.length) return null;
  const runsOut = withData.filter((t) => !exhausted[t] && Object.values(usage[t]?.windows ?? {}).some((w) => w.projection?.beforeReset && w.projection.exhaustAt));
  const note = "mt-1.5 text-meta text-ink-muted";
  return (
    <Card aria-label={tr("Uso de los planes")}>
      <CardTitle title={tr("Uso de los planes")} right={<span className="text-meta text-ink-faint">{tr("según lo que informó cada herramienta en su último paso")}</span>} />
      {runsOut.length ? (
        <p className="mb-3 rounded-lg border border-warn bg-warn-tint px-3 py-2 text-meta text-warn">
          {tr("Al ritmo actual, {tools} se queda sin uso antes de que se renueve: si se agota a mitad de una sesión, esos roles siguen en su respaldo.", { tools: listText(runsOut.map(b.toolName)) })}
        </p>
      ) : null}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {withData.map((t) => {
          const u = usage[t] ?? {};
          const windows = Object.entries(u.windows ?? {});
          const renewed = windows.filter(([, w]) => w.renewed).map(([name]) => planWindow(name));
          return (
            <div key={t} className="rounded-lg border border-line p-3">
              <div className="mb-2 flex items-center gap-2 text-ui text-ink">
                <BoardLogo b={b} id={t} />
                <strong>{b.toolName(t)}</strong>
                {u.plan ? <Pill tone="neutro">{tr("plan {plan}", { plan: u.plan })}</Pill> : null}
              </div>
              {exhausted[t] ? (
                <p className="text-meta font-semibold text-danger">
                  {tr("Sin uso hasta {when}", {
                    when: clock(exhausted[t].until),
                  })}
                </p>
              ) : null}
              {windows
                .filter(([, w]) => w.usedPercent !== null)
                .map(([name, w]) => {
                  const v = w.usedPercent ?? 0;
                  const p = w.projection;
                  return (
                    <div key={name} className="mt-2">
                      <div className="mb-1 flex justify-between gap-2 text-meta">
                        <span className="text-ink">{planWindow(name)}</span>
                        <span className="text-ink-faint">
                          {tr("{pct}% usado", { pct: v })}
                          {w.resetsAt ? ` · ${tr("se renueva {when}", { when: clock(w.resetsAt) })}` : ""}
                        </span>
                      </div>
                      <Bar parts={[[v, v >= 90 ? "var(--danger)" : v >= 80 ? "var(--warn)" : "var(--accent)"]]} />
                      {!p ? null : p.exhaustAt && p.beforeReset ? (
                        <p className={cn("mt-1.5 text-meta font-semibold", p.soon ? "text-danger" : "text-warn")}>
                          {tr("Al ritmo actual ({rate}% por hora) se termina {when}, antes de renovarse.", {
                            rate: decimal(p.perHour),
                            when: clock(p.exhaustAt),
                          })}
                        </p>
                      ) : (
                        <p className={note}>{tr("Al ritmo actual ({rate}% por hora) alcanza hasta que se renueva.", { rate: decimal(p.perHour) })}</p>
                      )}
                    </div>
                  );
                })}
              {/* Se renovó sin una lectura nueva: no se sabe cuánto lleva (no es 0%): se mide cuando un paso corre con ella */}
              {renewed.length ? (
                <p className={note}>
                  {listText(renewed)}: {tr("se renovó y no hay datos nuevos")}
                  {u.at ? ` ${tr("desde {date}", { date: new Date(u.at).toLocaleString(intlLocale(), { day: "numeric", month: "short", hourCycle: "h23", hour: "2-digit", minute: "2-digit" }) })}` : ""}.{" "}
                  {tr("opensoma lo mide cuando un paso corre con {tool}; si la usás por fuera (otra terminal, la web), también consume el plan.", { tool: b.toolName(t) })}
                </p>
              ) : null}
              {u.monthCredits ? (
                <p className={note}>
                  {tr("Créditos este mes: {n}", { n: decimal(u.monthCredits) })}
                  {u.monthProjection ? ` · ${tr("a este ritmo, ~{n} a fin de mes", { n: decimal(u.monthProjection) })}` : ""}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

// ── Una tarjeta por herramienta: tocarla filtra todo por ella (y otra vez, la suelta) ──
export function ToolKpis({ b, setView }: { b: Board; setView: SetView }) {
  if (!b.loaded) return <Faint>{tr("Calculando…")}</Faint>;
  const list = b.byTool(b.rows({ allTools: true })).sort((x, y) => y[1].tok - x[1].tok || y[1].calls - x[1].calls);
  if (!list.length) return <Faint>{tr("Sin consumo de IA en el período.")}</Faint>;
  const chosen = b.view.herramientas;
  return (
    <section aria-label={tr("Consumo por herramienta")} className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3">
      {list.map(([t, s]) => {
        const on = chosen.includes(t);
        return (
          <button
            key={t}
            type="button"
            aria-pressed={on}
            title={tr("Ver el consumo de {tool}", { tool: b.toolName(t) })}
            onClick={() => setView({ herramientas: on && chosen.length === 1 ? [] : [t] })}
            style={{ borderTopColor: b.toolColor(t) }}
            className={cn("rounded-lg border border-t-[3px] border-line bg-panel p-3 text-left hover:bg-surface-hover", on && "ring-2 ring-accent", chosen.length && !on && "opacity-50")}
          >
            <div className="flex items-center gap-2 text-ui text-ink">
              <BoardLogo b={b} id={t} />
              <span className="truncate">{b.toolName(t)}</span>
            </div>
            <div className="mt-1.5 text-[22px] leading-tight font-semibold text-ink tabular-nums">{s.tok ? compact(s.tok) : "—"}</div>
            <div className="text-meta text-ink-muted">{s.tok ? tr("tokens · {n} llamadas", { n: whole(s.calls) }) : tr("{n} llamadas · no informa tokens", { n: whole(s.calls) })}</div>
            <div className="mt-1 truncate text-meta text-ink-faint">{Object.keys(s.cred).length ? creditText(s.cred) : tr("sin créditos informados")}</div>
          </button>
        );
      })}
    </section>
  );
}

/** Una lista de barras: nombre, valor y la barra debajo. */
export function BarList({
  rows,
}: {
  rows: {
    key: string;
    name: ReactNode;
    value: string;
    pct: number;
    color: string;
  }[];
}) {
  return (
    <div className="grid gap-2.5">
      {rows.map((r) => (
        <div key={r.key}>
          <div className="mb-1 flex items-center justify-between gap-2 text-meta">
            <span className="flex min-w-0 items-center gap-1.5 truncate text-ink">{r.name}</span>
            <span className="shrink-0 text-ink-muted tabular-nums">{r.value}</span>
          </div>
          <Bar parts={[[r.pct, r.color]]} />
        </div>
      ))}
    </div>
  );
}

/** Detalle de una herramienta (cuando el filtro tiene una sola): uso, tokens por tipo, créditos y por proyecto. */
export function ToolDetail({ b, setView }: { b: Board; setView: SetView }) {
  const t = b.view.herramientas.length === 1 ? b.view.herramientas[0] : null;
  if (!b.loaded || !t) return null;
  const rows = b.rows();
  const s = sum(rows);
  const parts = tokenParts().map(([k, name, color]) => ({
    key: k,
    name,
    value: compact(s[k]),
    n: s[k],
    color,
  }));
  const maxPart = Math.max(...parts.map((p) => p.n), 1);
  const field = s.tok ? "tok" : "calls";
  const byProject = new Map<Recent, number>();
  for (const f of rows) byProject.set(f.r, (byProject.get(f.r) ?? 0) + f[field]);
  const projects = [...byProject].sort((x, y) => y[1] - x[1]);
  const maxProject = Math.max(...projects.map((x) => x[1]), 1);
  const cred = Object.entries(s.cred);
  const h4 = "mb-2 text-[11px] font-semibold tracking-wide text-ink-faint uppercase";
  const figure = (value: string, label: string) => (
    <div>
      <b className="block text-[18px] font-semibold text-ink tabular-nums">{value}</b>
      <span className="text-meta text-ink-muted">{label}</span>
    </div>
  );
  return (
    <Card>
      <div className="mb-4 flex items-center gap-3">
        <BoardLogo b={b} id={t} size={28} />
        <div className="flex-1">
          <h3 className="text-ui font-semibold text-ink">{b.toolName(t)}</h3>
          <Faint>{b.periodText}</Faint>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setView({ herramientas: [] })}>
          {tr("Ver todas las herramientas")}
        </Button>
      </div>
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        <div>
          <h4 className={h4}>{tr("Uso")}</h4>
          <div className="grid grid-cols-2 gap-3">
            {figure(s.tok ? compact(s.tok) : "—", tr("tokens"))}
            {figure(whole(s.calls), tr("llamadas"))}
            {figure(whole(s.fail), tr("con error"))}
            {figure(duration(s.ms), tr("tiempo de IA"))}
          </div>
        </div>
        <div>
          <h4 className={h4}>{tr("Tokens por tipo")}</h4>
          {s.tok ? <BarList rows={parts.map((p) => ({ ...p, pct: (p.n / maxPart) * 100 }))} /> : <Faint>{tr("Esta herramienta no informa tokens: su uso se ve en llamadas y créditos.")}</Faint>}
        </div>
        <div>
          <h4 className={h4}>{tr("Créditos")}</h4>
          {cred.length ? <Credits cred={s.cred} /> : <Faint>{tr("Sin créditos en el período (o la herramienta no los informa).")}</Faint>}
        </div>
        <div>
          <h4 className={h4}>{tr("Por proyecto")}</h4>

          <BarList
            rows={projects.map(([r, v]) => ({
              key: r.path,
              name: [<Dot key="d" color={b.colorOf(r)} />, r.name],
              value: `${compact(v)} ${field === "tok" ? tr("tokens") : tr("llamadas")}`,
              pct: (v / maxProject) * 100,
              color: b.colorOf(r),
            }))}
          />
        </div>
      </div>
    </Card>
  );
}

/** Créditos usados, por unidad (cada herramienta cuenta distinto). */
export function Credits({ cred, title }: { cred: Record<string, number>; title?: string }) {
  const entries = Object.entries(cred);
  if (!entries.length) return null;
  return (
    <div className="grid gap-1 text-meta">
      {title ? <div className="font-semibold text-ink">{title}</div> : null}
      {entries.map(([u, a]) => (
        <div key={u} className="flex justify-between gap-3 text-ink-muted">
          <span>{u}</span>
          <span className="tabular-nums">{amount(a)}</span>
        </div>
      ))}
    </div>
  );
}
