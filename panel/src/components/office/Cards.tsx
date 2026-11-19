"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Backpack, Crown, Eye, Flame, HeartHandshake, Layers, MessageCircleQuestion, PackageCheck, PiggyBank, RotateCw, ShieldHalf, Sparkles, Swords, Target, Trophy, Zap, type LucideIcon } from "lucide-react";
import { IntegrationIcon } from "@/components/team/IntegrationIcon";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { Pager, usePaged } from "@/components/ui/pager";
import { TOOL_NAMES } from "@/lib/tools";
import type { RunCards } from "@/lib/fs/cards-fs";
import type { Tool } from "@/types/run";
import type { OfficeWorld } from "@/lib/office/engine";
import { achievements, type Achievement, type AchievementId, type OfficeStats, type Rarity } from "@/lib/office/stats";
import { AgentAvatar } from "./AgentAvatar";
import { HOLO } from "./holo";
import { tr } from "@/i18n/text";

/*
 * El mazo de un agente, en su ficha: sus cartas, como las de un juego de rol. Cada carta es algo de verdad del equipo:
 * la **clase** (su rol), el **arma** (su herramienta y modelo) y las de **respaldo**, los **poderes** (sus skills) y
 * los **objetos** (las integraciones que puede usar). Al tocar una se da vuelta y cuenta para qué sirve. Solo muestra:
 * el equipo se cambia en su editor.
 *
 * Y los **logros**: las cartas que cada agente gana en la sesión por lo que hizo de verdad (`achievements` en
 * `lib/office/stats.ts`), con su rareza (común, rara, épica, legendaria). Se van sumando a su mazo y se revelan todas
 * juntas en la pantalla de fin de nivel (`Logros`).
 */

type Kind = "clase" | "arma" | "respaldo" | "poder" | "objeto";
type Carta = {
  key: string;
  kind: Kind | "logro";
  name: string;
  sub: string;
  text: string;
  icon: React.ReactNode;
  /** Solo los logros: su rareza (manda el color y el cartel) y de quién es (su robot, en la esquina). */
  rarity?: Rarity;
  badge?: React.ReactNode;
};

const RARITY: Record<Rarity, { label: string; color: string }> = {
  comun: { label: tr("Común"), color: "#9fb4d6" },
  rara: { label: tr("Rara"), color: "#5aa9ff" },
  epica: { label: tr("Épica"), color: "#c58cff" },
  legendaria: { label: tr("Legendaria"), color: "#f6c945" },
};

/** Cada logro: su nombre, su dibujo y qué cuenta su dorso (con el número que lo explica). */
const LOGRO: Record<AchievementId, { name: string; icon: LucideIcon; text: (n: number) => string }> = {
  "nivel-perfecto": { name: tr("Nivel perfecto"), icon: Trophy, text: (n) => tr("Tres estrellas: {n, plural, one {la tarea salió} other {las # tareas salieron}} a la primera, sin errores ni verificaciones fallidas.", { n }) },
  "a-la-primera": { name: tr("A la primera"), icon: Target, text: (n) => tr("{n, plural, one {Su tarea quedó hecha} other {Sus # tareas quedaron hechas}} sin volver ni una vez para corregir.", { n }) },
  "ojo-de-halcon": { name: tr("Ojo de halcón"), icon: Eye, text: (n) => tr("Encontró algo para corregir y devolvió el trabajo {n, plural, one {una vez} other {# veces}}.", { n }) },
  incansable: { name: tr("Incansable"), icon: Flame, text: (n) => tr("Quien más trabajó en la sesión: {n} en total.", { n }) },
  "segunda-vida": { name: tr("Segunda vida"), icon: Zap, text: (n) => tr("Su herramienta se quedó sin cupo o falló y siguió con una de respaldo ({n, plural, one {una vez} other {# veces}}).", { n }) },
  "buen-companero": { name: tr("Buen compañero"), icon: HeartHandshake, text: (n) => tr("Respondió {n, plural, one {una consulta} other {# consultas}} de sus compañeros.", { n }) },
  "pregunta-a-tiempo": { name: tr("Pregunta a tiempo"), icon: MessageCircleQuestion, text: (n) => tr("Consultó antes de suponer ({n, plural, one {una vez} other {# veces}}).", { n }) },
  "maestro-de-cartas": { name: tr("Maestro de cartas"), icon: Layers, text: (n) => tr("Usó {n} cartas distintas de su mazo, entre poderes y objetos.", { n }) },
  ahorrador: { name: tr("Ahorrador"), icon: PiggyBank, text: (n) => tr("Quien menos gastó por paso: unos {n} tokens cada uno.", { n }) },
  entrega: { name: tr("Entrega"), icon: PackageCheck, text: () => tr("Sacó la entrega de la sesión.") },
};

/** Un logro como carta (con el robot de quien lo ganó en la esquina, si se pasa el mundo). */
function cartaDeLogro(a: Achievement, world: OfficeWorld | null): Carta {
  const l = LOGRO[a.id];
  const Icon = l.icon;
  return {
    key: `logro:${a.id}:${a.role ?? "equipo"}`,
    kind: "logro",
    rarity: a.rarity,
    name: l.name,
    sub: a.role ?? tr("Todo el equipo"),
    text: l.text(a.n),
    icon: <Icon size={34} aria-hidden />,
    badge: world && a.role ? <AgentAvatar world={world} role={a.role} size={26} /> : undefined,
  };
}

const KIND: Record<Kind, { label: string; color: string }> = {
  clase: { label: tr("Clase"), color: "#f6c945" },
  arma: { label: tr("Arma"), color: "#3ee6f0" },
  respaldo: { label: tr("Respaldo"), color: "#9fb4d6" },
  poder: { label: tr("Poder"), color: "#b48cff" },
  objeto: { label: tr("Objeto"), color: "#5ef2a0" },
};

/** Cuántas cartas se ven a la vez (las demás, con el paginador). */
const PER_PAGE = 6;

const fetchCards = async (runId: string): Promise<RunCards> => {
  const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/cards`, { cache: "no-store" });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? tr("No se pudieron leer las cartas del equipo"));
  return res.json();
};

const toolName = (tool: string) => TOOL_NAMES[tool] ?? tool;

export function Mazo({
  runId,
  role,
  tool,
  model,
  decks = null,
  logros = [],
}: {
  /** Los mazos ya resueltos (la demo, que los inventa): con ellos no se le pide nada al servidor. */
  decks?: RunCards["roles"] | null;
  /** Los logros que lleva ganados en la sesión: van primero en su mazo. */
  logros?: Achievement[];
  /** La sesión de esta PC (`null`: la demo o la sesión de otra PC, donde solo se sabe con qué trabaja). */
  runId: string | null;
  role: string;
  /** Con qué trabaja ahora (lo que dijo la sesión): manda sobre lo que dice el equipo, por si cambió a una de respaldo. */
  tool: string | null;
  model: string | null;
}) {
  const q = useQuery({ queryKey: ["oficina", "cartas", runId], queryFn: () => fetchCards(runId!), enabled: Boolean(runId) && !decks, staleTime: 60_000 });
  const mine = (decks ?? q.data?.roles)?.[role] ?? null;
  const cartas: Carta[] = logros.map((a) => cartaDeLogro(a, null));
  if (mine) {
    cartas.push({
      key: "clase",
      kind: "clase",
      name: role,
      sub: mine.base ?? tr("Rol del equipo"),
      text: `${mine.description} ${mine.access === "write" ? tr("Puede cambiar archivos del proyecto.") : tr("Solo lee: no cambia archivos del proyecto.")}`,
      icon: <Crown size={34} aria-hidden />,
    });
  }
  const weapon = tool ?? mine?.tool ?? null;
  if (weapon) {
    cartas.push({
      key: "arma",
      kind: "arma",
      name: toolName(weapon),
      sub: model ?? mine?.model ?? tr("Modelo de la herramienta"),
      text: tr("Con esta herramienta trabaja en cada paso."),
      icon: TOOL_NAMES[weapon] ? <ToolIcon tool={weapon as Tool} size={38} /> : <Swords size={34} aria-hidden />,
    });
  }
  for (const t of mine?.fallback.filter((t) => t !== weapon) ?? []) {
    cartas.push({
      key: `respaldo:${t}`,
      kind: "respaldo",
      name: toolName(t),
      sub: tr("Herramienta de respaldo"),
      text: tr("Pasa a esta si la suya se queda sin cupo o falla."),
      icon: TOOL_NAMES[t] ? <ToolIcon tool={t as Tool} size={38} /> : <Swords size={34} aria-hidden />,
    });
  }
  for (const s of mine?.skills ?? []) {
    cartas.push({ key: `poder:${s.id}`, kind: "poder", name: s.name, sub: s.id, text: s.description || tr("Una skill que sigue cuando trabaja."), icon: <Sparkles size={34} aria-hidden /> });
  }
  for (const m of mine?.mcp ?? []) {
    cartas.push({
      key: `objeto:${m.id}`,
      kind: "objeto",
      name: m.title,
      sub: m.remote ? tr("Servicio en internet") : tr("Corre en esta PC"),
      text: m.description || tr("Una integración que puede usar mientras trabaja."),
      icon: <IntegrationIcon name={m.id} size={38} />,
    });
  }

  const { rows, pager } = usePaged(cartas, PER_PAGE);
  const [flipped, setFlipped] = useState<string | null>(null);
  const counts = (["poder", "objeto"] as const).map((k) => ({ k, n: cartas.filter((c) => c.kind === k).length }));

  return (
    <section className="flex flex-col gap-3">
      <style>{CSS}</style>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h4 className="text-meta font-semibold uppercase tracking-wider" style={{ color: HOLO.muted }}>
          {tr("Su mazo")}
        </h4>
        {mine &&
          counts.map(({ k, n }) => (
            <span key={k} className="text-meta font-medium tabular-nums" style={{ color: `color-mix(in srgb, ${KIND[k].color} 58%, #1c2540)` }}>
              {k === "poder" ? (n === 1 ? tr("1 poder") : tr("{n} poderes", { n })) : n === 1 ? tr("1 objeto") : tr("{n} objetos", { n })}
            </span>
          ))}
        {logros.length > 0 && (
          <span className="text-meta font-medium tabular-nums" style={{ color: `color-mix(in srgb, ${RARITY.legendaria.color} 58%, #1c2540)` }}>
            {tr("{n, plural, one {# logro} other {# logros}}", { n: logros.length })}
          </span>
        )}
        <span className="ml-auto inline-flex items-center gap-1 text-meta" style={{ color: HOLO.muted }}>
          <RotateCw size={11} aria-hidden /> {tr("Tocá una carta para darla vuelta")}
        </span>
      </div>
      {cartas.length === 0 ? (
        <p className="text-ui" style={{ color: HOLO.muted }}>
          {q.isLoading ? tr("Barajando…") : tr("Todavía no tiene cartas.")}
        </p>
      ) : (
        <ul className="flex flex-wrap justify-center gap-x-2 gap-y-4 px-1 pt-2 sm:justify-start">
          {rows.map((c, i) => (
            <li key={c.key} style={{ ["--giro" as string]: `${(i - (rows.length - 1) / 2) * 1.6}deg`, ["--entra" as string]: `${i * 55}ms` }}>
              <CartaView carta={c} flipped={flipped === c.key} onFlip={() => setFlipped((f) => (f === c.key ? null : c.key))} />
            </li>
          ))}
        </ul>
      )}
      <Pager {...pager} label={tr("Páginas del mazo")} />
      {!runId && !decks && (
        <p className="text-meta" style={{ color: HOLO.muted }}>
          {tr("Los poderes y los objetos se ven en las sesiones de esta PC.")}
        </p>
      )}
      {q.isError && (
        <p className="text-meta" style={{ color: "#ff9a9a" }}>
          {q.error instanceof Error ? q.error.message : tr("No se pudieron leer las cartas del equipo")}
        </p>
      )}
    </section>
  );
}

/** Cuántas cartas de logro se ven a la vez en el fin de nivel. */
const LOGROS_PER_PAGE = 10;

/**
 * Las cartas ganadas en la sesión, para la pantalla de fin de nivel: se revelan de a una (primero las más raras), cada
 * una con el robot de quien la ganó. Sin logros no muestra nada.
 */
export function Logros({ world, stats }: { world: OfficeWorld; stats: OfficeStats | null }) {
  const cartas = achievements(world, stats).map((a) => cartaDeLogro(a, world));
  const { rows, pager } = usePaged(cartas, LOGROS_PER_PAGE);
  const [flipped, setFlipped] = useState<string | null>(null);
  if (!cartas.length) return null;
  return (
    <section className="flex w-full flex-col items-center gap-3">
      <style>{CSS}</style>
      <h4 className="font-mono text-meta uppercase tracking-[0.3em]" style={{ color: RARITY.legendaria.color }}>
        {tr("{n, plural, one {# carta ganada} other {# cartas ganadas}}", { n: cartas.length })}
      </h4>
      <ul className="flex flex-wrap justify-center gap-x-2 gap-y-4 px-1 pt-1">
        {rows.map((c, i) => (
          <li key={c.key} className="oficina-carta-revela" style={{ ["--giro" as string]: `${(i - (rows.length - 1) / 2) * 1.2}deg`, ["--entra" as string]: `${900 + i * 260}ms` }}>
            <CartaView carta={c} flipped={flipped === c.key} onFlip={() => setFlipped((f) => (f === c.key ? null : c.key))} />
          </li>
        ))}
      </ul>
      <Pager {...pager} label={tr("Páginas de las cartas ganadas")} className="w-full" />
    </section>
  );
}

function CartaView({ carta, flipped, onFlip }: { carta: Carta; flipped: boolean; onFlip: () => void }) {
  const k = carta.kind === "logro" ? RARITY[carta.rarity ?? "comun"] : KIND[carta.kind];
  return (
    <button
      type="button"
      onClick={onFlip}
      aria-pressed={flipped}
      aria-label={`${k.label}: ${carta.name}. ${flipped ? carta.text : tr("Tocá para ver qué hace")}`}
      className="oficina-carta group relative block h-[176px] w-[124px] text-left outline-none"
      data-rareza={carta.rarity}
      style={{ ["--color" as string]: k.color }}
    >
      <span className="oficina-carta-in absolute inset-0 block" data-vuelta={flipped || undefined}>
        {/* El frente */}
        <span className="oficina-carta-cara absolute inset-0 flex flex-col items-center overflow-hidden rounded-lg px-2 pb-2 pt-1.5">
          <span className="flex w-full items-center justify-between text-[9px] font-bold uppercase tracking-[0.14em]" style={{ color: k.color }}>
            {k.label}
            {carta.kind === "respaldo" ? <ShieldHalf size={11} aria-hidden /> : carta.kind === "objeto" ? <Backpack size={11} aria-hidden /> : carta.kind === "logro" ? <Trophy size={11} aria-hidden /> : <span className="oficina-carta-gema" aria-hidden />}
          </span>
          <span className="oficina-carta-icono mt-2 grid size-[66px] shrink-0 place-items-center rounded-full" style={{ color: k.color }}>
            {carta.icon}
          </span>
          <span className="mt-2 line-clamp-2 w-full break-words text-center text-[12px] font-semibold leading-tight" style={{ color: HOLO.text }}>
            {carta.name}
          </span>
          <span className="mt-auto line-clamp-1 w-full break-all text-center font-mono text-[9px]" style={{ color: HOLO.muted }}>
            {carta.sub}
          </span>
          {carta.badge && (
            <span aria-hidden className="absolute bottom-[26px] right-1 grid size-[30px] place-items-center rounded-full" style={{ background: "#ffffff", border: `1px solid ${k.color}` }}>
              {carta.badge}
            </span>
          )}
          <span aria-hidden className="oficina-carta-brillo pointer-events-none absolute inset-0" />
        </span>
        {/* El dorso: para qué sirve */}
        <span className="oficina-carta-cara oficina-carta-dorso absolute inset-0 flex flex-col overflow-hidden rounded-lg p-2">
          <span className="text-[9px] font-bold uppercase tracking-[0.14em]" style={{ color: k.color }}>
            {carta.name}
          </span>
          <span className="oficina-holo-scroll mt-1 min-h-0 flex-1 overflow-y-auto break-words text-[10.5px] leading-snug" style={{ color: HOLO.text }}>
            {carta.text}
          </span>
        </span>
      </span>
    </button>
  );
}

const CSS = `
@keyframes oficina-carta-entra { from { opacity: 0; transform: translateY(14px) rotate(var(--giro, 0deg)) scale(.92); } to { opacity: 1; transform: rotate(var(--giro, 0deg)); } }
@keyframes oficina-carta-gema { 0%, 100% { opacity: .55; } 50% { opacity: 1; } }
.oficina-carta { perspective: 700px; transform: rotate(var(--giro, 0deg)); transition: transform .18s ease; animation: oficina-carta-entra .32s ease-out both; animation-delay: var(--entra, 0ms); }
.oficina-carta:hover, .oficina-carta:focus-visible { transform: translateY(-8px) rotate(0deg) scale(1.04); z-index: 2; }
.oficina-carta-in { transform-style: preserve-3d; transition: transform .45s cubic-bezier(.2, .8, .2, 1); }
.oficina-carta-in[data-vuelta] { transform: rotateY(180deg); }
.oficina-carta-cara { --holo-text: #1c2540; --holo-muted: rgba(72, 88, 120, .92); --tinta: color-mix(in srgb, var(--color) 58%, #1c2540); color: #1c2540; text-shadow: none; backface-visibility: hidden; -webkit-backface-visibility: hidden;
  /* Una carta clara, del mismo día que la ventana: blanca, con el color de su tipo en la franja de arriba, en un
     velo que baja desde ahí y en su borde */
  border: 1px solid color-mix(in srgb, var(--color) 55%, #d5ddea); border-top: 4px solid var(--color);
  background: linear-gradient(180deg, color-mix(in srgb, var(--color) 24%, #ffffff) 0%, #ffffff 44%, #f4f7fb 100%);
  box-shadow: 0 8px 18px rgba(30, 50, 100, .18), 0 1px 3px rgba(30, 50, 100, .12), inset 0 0 0 1px rgba(255, 255, 255, .7); }
.oficina-carta-cara > span:first-child { color: var(--tinta) !important; }
.oficina-carta:focus-visible .oficina-carta-cara { box-shadow: 0 0 0 2px var(--color), 0 0 20px var(--color); }
.oficina-carta-dorso { transform: rotateY(180deg); }
.oficina-carta-icono { color: var(--tinta) !important; background: radial-gradient(circle, #ffffff 0%, color-mix(in srgb, var(--color) 20%, #ffffff) 100%); border: 1.5px solid color-mix(in srgb, var(--color) 60%, #ffffff); box-shadow: 0 2px 6px color-mix(in srgb, var(--color) 28%, transparent); }
.oficina-carta-gema { width: 7px; height: 7px; transform: rotate(45deg); background: var(--tinta); box-shadow: 0 0 4px var(--color); animation: oficina-carta-gema 2.4s ease-in-out infinite; }
.oficina-carta-brillo { background: linear-gradient(115deg, transparent 35%, rgba(255, 255, 255, .7) 50%, transparent 65%); transform: translateX(-120%); transition: transform .6s ease; }
.oficina-carta:hover .oficina-carta-brillo { transform: translateX(120%); }
@keyframes oficina-carta-revela { 0% { opacity: 0; transform: translateY(26px) rotateY(180deg) scale(.7); } 55% { opacity: 1; transform: translateY(-6px) rotateY(0deg) scale(1.08); } 100% { opacity: 1; transform: none; } }
@keyframes oficina-carta-legendaria { 0%, 100% { filter: drop-shadow(0 0 6px rgba(246, 201, 69, .55)); } 50% { filter: drop-shadow(0 0 16px rgba(246, 201, 69, .95)); } }
@keyframes oficina-carta-barrido { 0%, 55% { transform: translateX(-120%); } 85%, 100% { transform: translateX(120%); } }
.oficina-carta-revela { perspective: 700px; }
.oficina-carta-revela > .oficina-carta { animation: oficina-carta-revela .7s cubic-bezier(.2, .8, .2, 1) both; animation-delay: var(--entra, 0ms); }
.oficina-carta[data-rareza="legendaria"] .oficina-carta-in { animation: oficina-carta-legendaria 2.2s ease-in-out infinite; }
.oficina-carta[data-rareza="legendaria"] .oficina-carta-brillo, .oficina-carta[data-rareza="epica"] .oficina-carta-brillo { animation: oficina-carta-barrido 3.4s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .oficina-carta, .oficina-carta-gema, .oficina-carta-revela > .oficina-carta, .oficina-carta[data-rareza] .oficina-carta-in, .oficina-carta[data-rareza] .oficina-carta-brillo { animation: none; } .oficina-carta-in, .oficina-carta-brillo, .oficina-carta { transition: none; } }
`;
