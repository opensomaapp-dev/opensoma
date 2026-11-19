"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Clock, Cpu, ExternalLink, FileText, ListChecks, Plus, RotateCcw, ShieldCheck, Star } from "lucide-react";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { OfficeWorld } from "@/lib/office/engine";
import { RobotAvatar } from "./RobotAvatar";
import { Logros } from "./Cards";
import { HOLO, HOLO_BOX, HoloDialog } from "./holo";
import { compact, duration, levelResult, type OfficeStats } from "@/lib/office/stats";
import { tr } from "@/i18n/text";

/*
 * La pantalla de fin de nivel: cuando la sesión termina bien, como en un juego, aparece el resultado con estrellas, el
 * equipo festejando, las tareas, el tiempo, el consumo, la calidad y quién más trabajó. Solo muestra lo que ya se
 * sabe (`levelResult`), más las cartas de logro que ganó cada agente (`Logros`, de `Cards.tsx`), que se revelan de a
 * una; los botones llevan al informe final, a la sesión o a una nueva.
 */

const GOLD = "#b7791f";
const STARS_TEXT = { 3: tr("Todo hecho a la primera"), 2: tr("Todo hecho, con algunas correcciones"), 1: tr("Quedaron tareas trabadas o salteadas") } as const;

export function FinNivel({
  world,
  stats,
  open,
  onOpenChange,
  onReport,
  onNew,
  sessionHref,
}: {
  world: OfficeWorld | null;
  stats: OfficeStats | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Abre el informe final (`null`: no hay, en la demo). */
  onReport: (() => void) | null;
  /** Lanza una sesión nueva (`null`: no se puede, en la demo). */
  onNew: (() => void) | null;
  sessionHref: string | null;
}) {
  return (
    <HoloDialog id="fin-nivel" open={open && Boolean(world)} onOpenChange={onOpenChange} width="w-[min(760px,calc(100vw-2rem))]">
      {open && world && <Contenido world={world} stats={stats} onReport={onReport} onNew={onNew} sessionHref={sessionHref} close={() => onOpenChange(false)} />}
    </HoloDialog>
  );
}

function Contenido({
  world,
  stats,
  onReport,
  onNew,
  sessionHref,
  close,
}: {
  world: OfficeWorld;
  stats: OfficeStats | null;
  onReport: (() => void) | null;
  onNew: (() => void) | null;
  sessionHref: string | null;
  close: () => void;
}) {
  const r = levelResult(world, stats);
  const roles = [...new Set(world.actors.map((a) => a.role))];
  const btn = "inline-flex items-center gap-2 rounded-md px-4 py-2 text-ui font-semibold transition-shadow hover:shadow-[0_0_18px_rgba(47, 111, 237,.45)]";
  const btnStyle = { background: "rgba(47, 111, 237,0.16)", border: `1px solid ${HOLO.line}`, color: HOLO.text };

  return (
    <div className="oficina-holo-scroll relative min-h-0 flex-1 overflow-y-auto">
      <style>{CSS}</style>
      <div className="flex flex-col items-center gap-5 p-6 pr-12 text-center sm:pr-6">
        <div>
          <p className="font-mono text-meta tracking-[0.3em] uppercase" style={{ color: HOLO.muted }}>
            {tr("Sesión terminada")}
          </p>
          <DialogTitle className="oficina-holo-glow mt-1 text-[28px] font-bold" style={{ color: HOLO.text }}>
            {tr("¡Nivel completado!")}
          </DialogTitle>
          <DialogDescription className="mt-1 truncate text-ui" style={{ color: HOLO.muted }} title={world.title}>
            {world.title}
          </DialogDescription>
        </div>

        {/* Las estrellas: entran de a una */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-end gap-3" role="img" aria-label={tr("{stars} de 3 estrellas: {v2}", { stars: r.stars, v2: STARS_TEXT[r.stars] })}>
            {[1, 2, 3].map((i) => {
              const on = i <= r.stars;
              return (
                <Star
                  key={i}
                  size={i === 2 ? 52 : 40}
                  aria-hidden
                  className="oficina-fin-star"
                  style={{
                    animationDelay: `${250 + i * 220}ms`,
                    color: on ? GOLD : "rgba(72, 88, 120,0.25)",
                    fill: on ? GOLD : "transparent",
                    filter: on ? `drop-shadow(0 0 10px ${GOLD}aa)` : "none",
                  }}
                />
              );
            })}
          </div>
          <p className="text-meta" style={{ color: HOLO.muted }}>
            {STARS_TEXT[r.stars]}
          </p>
        </div>

        {/* El equipo, festejando */}
        <div className="flex flex-wrap justify-center gap-1">
          {roles.map((role, i) => (
            <div key={role} className="oficina-fin-jump" style={{ animationDelay: `${i * 120}ms` }} title={role}>
              <RobotAvatar world={world} role={role} size={40} active />
            </div>
          ))}
        </div>

        <dl className="grid w-full grid-cols-2 gap-3 text-left sm:grid-cols-3">
          <Tile icon={<ListChecks size={14} aria-hidden />} label={tr("Tareas hechas")} value={r.done} suffix={" " + tr("de {total}", { total: r.total })}>
            {[r.skipped && tr("{n, plural, one {# salteada} other {# salteadas}}", { n: r.skipped }), r.blocked && tr("{n, plural, one {# trabada} other {# trabadas}}", { n: r.blocked })].filter(Boolean).join(" · ") || tr("Ninguna quedó afuera")}
          </Tile>
          <Tile icon={<Clock size={14} aria-hidden />} label={tr("Tiempo")} text={r.durationMs !== null ? duration(r.durationMs) : "—"}>
            {tr("Del primer al último paso")}
          </Tile>
          <Tile icon={<Cpu size={14} aria-hidden />} label={tr("Consumo")} text={r.tokens !== null ? tr("{tokens} tokens", { tokens: compact(r.tokens) }) : "—"}>
            {r.calls !== null ? tr("{calls} llamadas a la IA", { calls: r.calls }) : tr("Leyendo el consumo…")}
          </Tile>
          <Tile icon={<RotateCcw size={14} aria-hidden />} label={tr("Correcciones")} value={r.returns}>
            {r.returns === 0 ? tr("Ninguna tarea volvió") : tr("Veces que una tarea volvió para corregir")}
          </Tile>
          <Tile icon={<ShieldCheck size={14} aria-hidden />} label={tr("Verificaciones")} value={r.checks.ok} suffix={r.checks.fail ? " " + tr("· {fail} fallaron", { fail: r.checks.fail }) : " pasaron"}>
            {r.failed ? tr("{failed} pasos con error", { failed: r.failed }) : tr("Ningún paso con error")}
          </Tile>
          {r.mvp && (
            <div className="flex items-center gap-3 rounded-md p-3" style={{ ...HOLO_BOX, border: `1px solid ${GOLD}66`, boxShadow: `0 0 14px ${GOLD}22` }}>
              <RobotAvatar world={world} role={r.mvp.role} size={44} active />
              <div className="min-w-0">
                <dt className="text-meta" style={{ color: GOLD }}>
                  {tr("Quien más trabajó")}
                </dt>
                <dd className="truncate text-ui font-semibold">{r.mvp.role}</dd>
                <dd className="text-meta" style={{ color: HOLO.muted }}>
                  {r.mvp.count} {r.mvp.unit === "pasos" ? (r.mvp.count === 1 ? tr("paso") : tr("pasos")) : r.mvp.count === 1 ? tr("tarea") : tr("tareas")}
                </dd>
              </div>
            </div>
          )}
        </dl>

        {/* Las cartas que ganó cada uno, reveladas de a una */}
        <Logros world={world} stats={stats} />

        <div className="flex flex-wrap justify-center gap-2">
          {onReport && (
            <button
              type="button"
              onClick={onReport}
              className={btn}
              style={{ background: "rgba(183, 121, 31,0.16)", border: `1px solid ${GOLD}`, color: "#8a5a0b" }}
            >
              <FileText size={15} aria-hidden /> {tr("Leer el informe final")}
            </button>
          )}
          {onNew && (
            <button type="button" onClick={onNew} className={btn} style={btnStyle}>
              <Plus size={15} aria-hidden /> {tr("Nueva sesión")}
            </button>
          )}
          {sessionHref && (
            <Link href={sessionHref} className={btn} style={btnStyle}>
              {tr("Ir a la sesión")} <ExternalLink size={13} aria-hidden />
            </Link>
          )}
          <button type="button" onClick={close} className={btn} style={{ ...btnStyle, background: "transparent" }}>
            {tr("Seguir mirando")}
          </button>
        </div>
      </div>
    </div>
  );
}

function Tile({
  icon,
  label,
  value,
  text,
  suffix = "",
  children,
}: {
  icon: React.ReactNode;
  label: string;
  /** Un número: sube desde cero al abrir. */
  value?: number;
  text?: string;
  suffix?: string;
  children: React.ReactNode;
}) {
  const shown = useCountUp(value ?? 0);
  return (
    <div className="rounded-md p-3" style={HOLO_BOX}>
      <dt className="flex items-center gap-1.5 text-meta" style={{ color: HOLO.muted }}>
        {icon} {label}
      </dt>
      <dd className="mt-0.5 text-[20px] font-semibold tabular-nums">
        {value !== undefined ? shown : text}
        {suffix && <span className="text-meta font-normal" style={{ color: HOLO.muted }}>{suffix}</span>}
      </dd>
      <dd className="text-meta" style={{ color: HOLO.muted }}>
        {children}
      </dd>
    </div>
  );
}

/** Un número que sube desde cero (como el puntaje al final de un nivel); sin animación si se pidió menos movimiento. */
function useCountUp(target: number, ms = 900) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const start = performance.now();
    const frame = (now: number) => {
      const k = still ? 1 : Math.min(1, (now - start) / ms);
      setShown(Math.round(target * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return shown;
}

const CSS = `
@keyframes oficina-fin-star { 0% { transform: scale(0) rotate(-40deg); opacity: 0; } 70% { transform: scale(1.25) rotate(8deg); opacity: 1; } 100% { transform: scale(1) rotate(0); opacity: 1; } }
@keyframes oficina-fin-jump { 0%, 100% { transform: translateY(0); } 40% { transform: translateY(-8px); } }
.oficina-fin-star { animation: oficina-fin-star .5s cubic-bezier(.2,.9,.3,1.3) both; }
.oficina-fin-jump { animation: oficina-fin-jump 1.1s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .oficina-fin-star, .oficina-fin-jump { animation: none; } }
`;
