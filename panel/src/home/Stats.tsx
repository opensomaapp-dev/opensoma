import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { tr } from "@/i18n/text";
import { DayBars, Donut } from "./Charts";
import { periodLine } from "./Dashboard";
import { change, sessionState, TONE_COLOR, tokenParts, type Board, type Row } from "./data";
import { compact, percent, shortDay, shortDuration, whole } from "./format";
import { BoardLogo, Card, CardTitle, Delta, Dot, Faint, Meter, useTip } from "./ui";
import { studio, type Recent } from "./studio";

/** Las estadísticas del inicio: comparan proyectos y herramientas y muestran el ritmo de trabajo, con los filtros. */

const Dash = () => <span className="text-ink-faint">—</span>;
function Table({ head, children }: { head: [string, string?][]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-ui">
        <thead>
          <tr className="border-b border-line text-left text-[11px] tracking-wide text-ink-faint uppercase">
            {head.map(([text, title], i) => (
              <th key={i} title={title} className="px-2 py-2 font-semibold whitespace-nowrap first:pl-0">
                {text}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_td]:px-2 [&_td]:py-2 [&_td]:tabular-nums [&_td:first-child]:pl-0 [&_tr]:border-b [&_tr]:border-line [&_tr:last-child]:border-b-0">{children}</tbody>
      </table>
    </div>
  );
}
const Named = ({ title, children }: { title: string; children: ReactNode }) => (
  <div title={title} className="flex min-w-0 items-center gap-2 text-ink">
    {children}
  </div>
);

// ── Eficiencia por proyecto ──────────────────────────────────────────────────
// Lo que cuesta una tarea terminada y qué parte del consumo fue retrabajo (projects-overview.mjs → doneTasks y las
// columnas st / rw de las filas por día). Tocar un proyecto abre su Observabilidad.
export function Efficiency({ b }: { b: Board }) {
  const inRange = (d: string, ds: string[] | null) => Boolean(ds && d >= ds[0] && d <= ds[ds.length - 1]);
  const byProject = new Map<Recent, Row[]>();
  for (const f of b.rows()) byProject.set(f.r, [...(byProject.get(f.r) ?? []), f]);
  const average = (ts: { tok: number }[]) => (ts.length ? ts.reduce((a, t) => a + t.tok, 0) / ts.length : null);
  const data = b.projects
    .map((r) => {
      const all = b.overviewOf(r)?.doneTasks ?? [];
      const tasks = all.filter((t) => inRange(t.d, b.days));
      const rows = byProject.get(r) ?? [];
      const st = rows.reduce((a, f) => a + (f.st ?? 0), 0);
      const rw = rows.reduce((a, f) => a + (f.rw ?? 0), 0);
      return {
        r,
        tasks: tasks.length,
        perTask: average(tasks),
        perTaskBefore: average(all.filter((t) => inRange(t.d, b.prevDays))),
        rework: st ? (rw / st) * 100 : null,
      };
    })
    .filter((x) => x.tasks || x.rework !== null)
    .sort((x, y) => (y.perTask ?? 0) - (x.perTask ?? 0));
  return (
    <Card>
      <CardTitle title={tr("Eficiencia por proyecto")} sub={periodLine(b, tr("Tareas terminadas"))} />
      {!b.loaded ? (
        <Faint>{tr("Calculando…")}</Faint>
      ) : !data.length ? (
        <Faint>{tr("Sin tareas terminadas con estos filtros.")}</Faint>
      ) : (
        <Table
          head={[
            [tr("Proyecto")],
            [tr("Tareas terminadas")],
            [tr("Tokens por tarea"), tr("Lo que cuesta, en promedio, sacar una tarea")],
            [tr("Retrabajo"), tr("Parte del consumo de las sesiones que fue repetir trabajo (correcciones, revisar de nuevo, reintentos)")],
            [""],
          ]}
        >
          {data.map((x) => (
            <tr key={x.r.path}>
              <td>
                <Named title={x.r.path}>
                  <Dot color={b.colorOf(x.r)} />
                  <span className="truncate">{x.r.name}</span>
                </Named>
              </td>
              <td>{whole(x.tasks)}</td>
              <td>
                {x.perTask === null ? <Dash /> : compact(x.perTask)}
                {x.perTask !== null && x.perTaskBefore !== null ? (
                  <Delta
                    change={change(b, x.perTask, x.perTaskBefore, {
                      better: "baja",
                    })}
                  />
                ) : null}
              </td>
              <td>{x.rework === null ? <Dash /> : <Meter pct={x.rework} color={x.rework >= 30 ? "var(--danger)" : x.rework >= 15 ? "var(--warn)" : "var(--ok)"} />}</td>
              <td className="text-right">
                <Button
                  variant="secondary"
                  size="sm"
                  title={tr("Abrir la Observabilidad de {project}", {
                    project: x.r.name,
                  })}
                  onClick={() => studio?.open(x.r.path, "/observability")}
                >
                  {tr("Ver detalle")}
                </Button>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

// ── Rendimiento por herramienta: cuánto rinde cada una por llamada ───────────
export function Performance({ b }: { b: Board }) {
  const list = b.byTool(b.rows()).sort((x, y) => y[1].calls - x[1].calls);
  return (
    <Card>
      <CardTitle title={tr("Rendimiento por herramienta")} sub={periodLine(b, tr("Promedios por llamada"))} />
      {!b.loaded ? (
        <Faint>{tr("Calculando…")}</Faint>
      ) : !list.length ? (
        <Faint>{tr("Sin llamadas con estos filtros.")}</Faint>
      ) : (
        <Table
          head={[
            [tr("Herramienta")],
            [tr("Tokens por llamada")],
            [tr("Tiempo medio")],
            [tr("Errores"), tr("Llamadas que terminaron con error")],
            [tr("Caché"), tr("Parte de lo que leyó el modelo que vino de la caché (más es mejor: cuesta menos)")],
          ]}
        >
          {list.map(([t, s]) => {
            const read = s.in + s.cr + s.cw;
            const errors = s.calls ? (s.fail / s.calls) * 100 : 0;
            return (
              <tr key={t}>
                <td>
                  <Named title={b.toolName(t)}>
                    <BoardLogo b={b} id={t} />
                    <span className="truncate">{b.toolName(t)}</span>
                  </Named>
                </td>
                <td>{s.tok ? compact(s.tok / s.calls) : <Dash />}</td>
                <td>{s.ms ? shortDuration(s.ms / s.calls) : <Dash />}</td>
                <td>
                  <Meter pct={errors} color={errors > 15 ? "var(--danger)" : errors > 5 ? "var(--warn)" : "var(--ok)"} />
                </td>
                <td>{read ? <Meter pct={(s.cr / read) * 100} color="#34d399" /> : <Dash />}</td>
              </tr>
            );
          })}
        </Table>
      )}
    </Card>
  );
}

// ── Composición de los tokens: barras al 100% por herramienta ────────────────
export function Composition({ b }: { b: Board }) {
  const tooltip = useTip();
  const parts = tokenParts();
  const list = b
    .byTool(b.rows())
    .filter(([, s]) => s.in + s.out + s.cr + s.cw > 0)
    .sort((x, y) => y[1].tok - x[1].tok);
  return (
    <Card>
      <CardTitle title={tr("Composición de los tokens")} sub={periodLine(b, tr("Entrada, salida y caché"))} />
      {!b.loaded ? (
        <Faint>{tr("Calculando…")}</Faint>
      ) : !list.length ? (
        <Faint>{tr("Ninguna herramienta informó el detalle de sus tokens con estos filtros.")}</Faint>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-meta text-ink-muted">
            {parts.map(([k, name, color]) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <Dot color={color} />
                {name}
              </span>
            ))}
          </div>
          <div className="grid gap-2.5">
            {list.map(([t, s]) => {
              const total = parts.reduce((a, [k]) => a + s[k], 0);
              return (
                <div key={t} className="grid grid-cols-[minmax(90px,130px)_1fr] items-center gap-3">
                  <span title={b.toolName(t)} className="flex min-w-0 items-center gap-1.5 text-meta text-ink">
                    <BoardLogo b={b} id={t} size={14} />
                    <span className="truncate">{b.toolName(t)}</span>
                  </span>
                  <div
                    className="flex h-3 overflow-hidden rounded bg-surface-sunk"
                    onMouseMove={(e) =>
                      tooltip.show(
                        e,
                        b.toolName(t),
                        parts.map(([k, name, color]) => [color, name, `${compact(s[k])} · ${Math.round((s[k] / total) * 100)}%`]),
                      )
                    }
                    onMouseLeave={tooltip.hide}
                  >
                    {parts.map(([k, , color]) =>
                      s[k] > 0 ? (
                        <span
                          key={k}
                          style={{
                            width: `${(s[k] / total) * 100}%`,
                            background: color,
                          }}
                        />
                      ) : null,
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </Card>
  );
}

// ── Sesiones por estado ──────────────────────────────────────────────────────
export function SessionsByState({ b }: { b: Board }) {
  const runs = b.projects.flatMap((r) => (b.overviewOf(r)?.runs ?? []).filter((x) => x.day && x.day >= b.days[0]));
  const m = new Map<string, number>();
  for (const x of runs) {
    const k = x.active ? "running" : x.status;
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  const slices = [...m]
    .map(([k, v]) => {
      const [name, tone] = sessionState(k);
      return { key: k, name, value: v, color: TONE_COLOR[tone] };
    })
    .sort((x, y) => y.value - x.value);
  return (
    <Card>
      <CardTitle title={tr("Sesiones por estado")} sub={periodLine(b, tr("Las que arrancaron"))} />
      {!b.loaded ? <Faint>{tr("Calculando…")}</Faint> : !runs.length ? <Faint>{tr("Sin sesiones en el período.")}</Faint> : <Donut slices={slices} unit={runs.length === 1 ? tr("sesión") : tr("sesiones")} />}
    </Card>
  );
}

// ── Llamadas y errores por día (en rojo, las que fallaron) ───────────────────
export function Calls({ b }: { b: Board }) {
  const index = new Map(b.days.map((d, i) => [d, i]));
  const ok = b.days.map(() => 0);
  const bad = b.days.map(() => 0);
  for (const f of b.rows()) {
    const i = index.get(f.d);
    if (i === undefined) continue;
    ok[i] += f.calls - f.fail;
    bad[i] += f.fail;
  }
  const total = b.days.map((_, i) => ok[i] + bad[i]);
  const activeDays = total.filter(Boolean).length;
  const all = total.reduce((a, v) => a + v, 0);
  const peak = total.reduce((m, v, i) => (v > total[m] ? i : m), 0);
  const errors = bad.reduce((a, v) => a + v, 0);
  const stat = (value: string, label: string) => (
    <div>
      <b className="block text-[16px] font-semibold text-ink tabular-nums">{value}</b>
      <span className="text-meta text-ink-muted">{label}</span>
    </div>
  );
  return (
    <Card>
      <CardTitle title={tr("Llamadas y errores por día")} sub={periodLine(b, tr("Llamadas a la IA"))} />
      {!b.loaded ? (
        <Faint>{tr("Calculando…")}</Faint>
      ) : (
        <>
          <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            {stat(activeDays ? whole(all / activeDays) : "—", tr("promedio por día activo"))}
            {stat(all ? `${whole(total[peak])} · ${shortDay(b.days[peak])}` : "—", tr("día pico"))}
            {stat(tr("{a} de {b}", { a: activeDays, b: b.days.length }), tr("días con actividad"))}
            {stat(all ? percent((errors / all) * 100) : "—", tr("llamadas con error"))}
          </div>
          {!all ? (
            <Faint className="flex h-[200px] items-center justify-center">{tr("Sin llamadas con estos filtros.")}</Faint>
          ) : (
            <DayBars
              days={b.days}
              height={200}
              lines={3}
              minStep={1}
              label={tr("Llamadas y errores por día")}
              // El promedio por día activo: línea punteada de referencia
              reference={all / activeDays}
              series={[
                { name: tr("bien"), color: "var(--accent)", values: ok },
                { name: tr("con error"), color: "var(--danger)", values: bad },
              ]}
              tip={(i) => [
                `${shortDay(b.days[i])} · ${tr("{n} llamadas", { n: whole(total[i]) })}`,
                [
                  ["var(--accent)", tr("bien"), whole(ok[i])],
                  ["var(--danger)", tr("con error"), whole(bad[i])],
                ],
              ]}
            />
          )}
        </>
      )}
    </Card>
  );
}

// ── Mapa de actividad: herramientas × días (más intenso = más llamadas ese día) ──
export function ActivityMap({ b }: { b: Board }) {
  const tooltip = useTip();
  const index = new Map(b.days.map((d, i) => [d, i]));
  const m = new Map<string, number[]>();
  for (const f of b.rows()) {
    const i = index.get(f.d);
    if (i === undefined) continue;
    if (!m.has(f.t))
      m.set(
        f.t,
        b.days.map(() => 0),
      );
    m.get(f.t)![i] += f.calls;
  }
  const total = (v: number[]) => v.reduce((a, x) => a + x, 0);
  const list = [...m].sort((x, y) => total(y[1]) - total(x[1]));
  const max = Math.max(...list.flatMap(([, v]) => v), 1);
  // El eje de días, cada tanto, para que no se encimen
  const every = Math.ceil(b.days.length / 8);
  return (
    <Card>
      <CardTitle title={tr("Mapa de actividad")} sub={periodLine(b, tr("Llamadas por herramienta y día"))} />
      {!b.loaded ? (
        <Faint>{tr("Calculando…")}</Faint>
      ) : !list.length ? (
        <Faint>{tr("Sin actividad con estos filtros.")}</Faint>
      ) : (
        <>
          <div
            className="grid items-center gap-[3px]"
            style={{
              gridTemplateColumns: `minmax(80px, 120px) repeat(${b.days.length}, minmax(0, 1fr))`,
            }}
          >
            {list.flatMap(([t, values]) => [
              <span key={t} title={b.toolName(t)} className="truncate pr-2 text-meta text-ink">
                {b.toolName(t)}
              </span>,
              ...values.map((v, i) => (
                <span
                  key={`${t}${i}`}
                  className="h-4 rounded-[2px] bg-surface-sunk"
                  style={
                    v
                      ? {
                          background: b.toolColor(t),
                          opacity: 0.25 + 0.75 * (v / max),
                        }
                      : undefined
                  }
                  onMouseMove={(e) => tooltip.show(e, `${b.toolName(t)} · ${shortDay(b.days[i])}`, [[b.toolColor(t), tr("llamadas"), whole(v)]])}
                  onMouseLeave={tooltip.hide}
                />
              )),
            ])}
            <span />
            {b.days.map((d, i) => (
              <span key={d} className="overflow-visible text-center text-[10px] whitespace-nowrap text-ink-faint">
                {(b.days.length - 1 - i) % every === 0 ? shortDay(d) : ""}
              </span>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-end gap-1 text-[10px] text-ink-faint">
            <span className="mr-1">{tr("menos")}</span>
            {[0.25, 0.5, 0.75, 1].map((o) => (
              <i key={o} className="size-3 rounded-[2px] bg-accent" style={{ opacity: o }} />
            ))}
            <span className="ml-1">{tr("más")}</span>
          </div>
        </>
      )}
    </Card>
  );
}
