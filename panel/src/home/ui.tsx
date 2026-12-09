import { createContext, useCallback, useContext, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { AlertTriangle, CircleCheck, CircleX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";
import type { Board, Change, Tone } from "./data";
import type { Tool } from "./studio";

/** Las piezas que comparten las pantallas del inicio. */

// ── Tarjetas y textos ────────────────────────────────────────────────────────
export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("rounded-lg border border-line bg-panel p-4", className)} {...props} />;
}
export function CardTitle({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-ui font-semibold text-ink">{title}</h3>
        {sub ? <p className="mt-0.5 text-meta text-ink-faint">{sub}</p> : null}
      </div>
      {/* Lo de la derecha no se achica ni se parte cuando el subtítulo es largo */}
      {right ? <div className="shrink-0">{right}</div> : null}
    </div>
  );
}
export const Faint = ({ className, ...p }: React.ComponentProps<"p">) => <p className={cn("text-meta text-ink-faint", className)} {...p} />;
export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <div className="mt-8 mb-3 flex flex-wrap items-baseline gap-3">
      <h2 className="text-[16px] font-semibold text-ink">{title}</h2>
      {right}
    </div>
  );
}

/** Un cuadradito del color de un proyecto o una herramienta. */
export const Dot = ({ color, className }: { color: string; className?: string }) => <i className={cn("inline-block size-2.5 shrink-0 rounded-[3px]", className)} style={{ background: color }} />;

/** Barra de avance: una o varias partes ([porcentaje, color]). */
export function Bar({ parts, className, title }: { parts: [number, string][]; className?: string; title?: string }) {
  return (
    <div className={cn("flex h-1.5 overflow-hidden rounded-full bg-surface-sunk", className)} title={title}>
      {parts.map(([pct, color], i) => (
        <span
          key={i}
          style={{
            width: `${Math.min(100, Math.max(0, pct))}%`,
            background: color,
          }}
        />
      ))}
    </div>
  );
}
export function Meter({ pct, color }: { pct: number; color: string }) {
  return (
    <span className="inline-flex items-center gap-2 tabular-nums">
      {pct < 10 && pct > 0 ? pct.toFixed(1) : Math.round(pct)}%
      <Bar parts={[[pct, color]]} className="w-14" />
    </span>
  );
}

const TONE: Record<Tone, string> = {
  ok: "bg-ok-tint text-ok",
  trabaja: "bg-accent-tint text-accent-text",
  alerta: "bg-warn-tint text-warn",
  mal: "bg-danger-tint text-danger",
  neutro: "bg-neutral-tint text-ink-muted",
};
/** La pastilla con el estado de algo (una sesión, una PC). */
export const Pill = ({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) => (
  <span className={cn("inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap", TONE[tone], className)}>{children}</span>
);

export function Delta({ change }: { change: Change }) {
  if (!change) return null;
  return (
    <span title={change.title} className={cn("ml-1.5 text-[11px] font-semibold", change.tone === "bien" ? "text-ok" : change.tone === "mal" ? "text-danger" : "text-ink-faint")}>
      {change.text}
    </span>
  );
}

/** Botones de una sola elección, pegados (período, apilar por…). */
export function Segmented<T extends string>({ value, options, onChange, label, small }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string; small?: boolean }) {
  return (
    <div role="group" aria-label={label} className="inline-flex shrink-0 overflow-hidden rounded border border-line-strong">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={cn("border-r border-line-strong px-3 whitespace-nowrap last:border-r-0", small ? "h-7 text-[12px]" : "h-control text-ui", v === value ? "bg-accent text-white" : "bg-surface text-ink-muted hover:bg-surface-hover")}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
/** Un filtro que se prende y se apaga (un proyecto, una herramienta). */
export function Chip({ on, onClick, title, children }: { on: boolean; onClick: () => void; title?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={cn("inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12px]", on ? "border-accent bg-accent-tint text-accent-text" : "border-line-strong bg-surface text-ink-muted hover:bg-surface-hover")}
    >
      {children}
    </button>
  );
}

/** Lo que se toca como un botón sin serlo (una fila, una tarjeta): también anda con Enter y la barra. */
export const pressable = (action: () => void) => ({
  role: "button" as const,
  tabIndex: 0,
  onClick: action,
  onKeyDown: (e: KeyboardEvent) => {
    if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
      e.preventDefault();
      action();
    }
  },
});

// ── Logos de las herramientas ────────────────────────────────────────────────
/** El logo de una herramienta (o sus letras sobre el color de la marca). Los logos viajan con la app: `ui/tools/`. */
export function ToolLogo({ tool, size = 16, className }: { tool: Tool | undefined; size?: number; className?: string }) {
  const style: CSSProperties = { width: size, height: size };
  if (!tool) return <i className={cn("inline-block shrink-0 rounded-[3px] bg-ink-faint", className)} style={style} />;
  // El logo de Ollama es negro: en modo oscuro se invierte
  // (una imagen común: el inicio no tiene servidor que las achique)
  // eslint-disable-next-line @next/next/no-img-element
  if (tool.logo) return <img src={`tools/${tool.logo}`} alt="" style={style} className={cn("shrink-0 object-contain", tool.id === "ollama" && "dark:invert", className)} />;
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded font-semibold text-white", className)}
      style={{
        ...style,
        background: tool.color,
        fontSize: Math.max(8, size * 0.42),
      }}
    >
      {tool.letras}
    </span>
  );
}
export const BoardLogo = ({ b, id, size }: { b: Board; id: string; size?: number }) => (b.tools[id] ? <ToolLogo tool={b.tools[id]} size={size} /> : <Dot color={b.toolColor(id)} />);

// ── Alertas: bien, cuidado y error ───────────────────────────────────────────
export type AlertKind = "ok" | "aviso" | "error";
const ALERT: Record<AlertKind, { box: string; icon: string; Icon: typeof CircleCheck }> = {
  ok: { box: "border-ok bg-ok-tint", icon: "text-ok", Icon: CircleCheck },
  aviso: {
    box: "border-warn bg-warn-tint",
    icon: "text-warn",
    Icon: AlertTriangle,
  },
  error: {
    box: "border-danger bg-danger-tint",
    icon: "text-danger",
    Icon: CircleX,
  },
};
/** Una alerta dentro de una pantalla: ícono, título y texto, con el color de lo que es. */
export function Alert({ kind, title, children, className }: { kind: AlertKind; title: ReactNode; children?: ReactNode; className?: string }) {
  const { box, icon, Icon } = ALERT[kind];
  return (
    <div role={kind === "error" ? "alert" : "status"} className={cn("flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-ui", box, className)}>
      <Icon size={18} aria-hidden className={cn("mt-px shrink-0", icon)} />
      <div className="min-w-0">
        <div className="font-semibold text-ink">{title}</div>
        {children ? <div className="mt-0.5 break-words whitespace-pre-wrap text-ink-muted">{children}</div> : null}
      </div>
    </div>
  );
}

// ── Preguntar y avisar en una ventanita propia (en vez de las del sistema) ───
type Question = {
  kind?: AlertKind;
  title: string;
  text?: string;
  accept: string;
  cancel?: boolean;
};
const AskContext = createContext<(q: Question) => Promise<boolean>>(async () => false);
/** `const ask = useAsk()`; `await ask({ title, text, accept })` devuelve si la persona aceptó. */
export const useAsk = () => useContext(AskContext);

export function AskProvider({ children }: { children: ReactNode }) {
  const [q, setQ] = useState<Question | null>(null);
  const resolver = useRef<(v: boolean) => void>(() => {});
  const ask = useCallback(
    (question: Question) =>
      new Promise<boolean>((resolve) => {
        resolver.current = resolve;
        setQ(question);
      }),
    [],
  );
  const answer = (v: boolean) => {
    resolver.current(v);
    setQ(null);
  };
  const kind = q?.kind ?? "aviso";
  const { icon, Icon } = ALERT[kind];
  return (
    <AskContext.Provider value={ask}>
      {children}
      <Dialog open={q !== null} onOpenChange={(open) => !open && answer(false)}>
        <DialogContent showCloseButton={false} className={cn("border-t-[3px] sm:max-w-md", kind === "ok" ? "border-t-ok" : kind === "error" ? "border-t-danger" : "border-t-warn")}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2.5">
              <Icon size={22} aria-hidden className={cn("shrink-0", icon)} />
              {q?.title}
            </DialogTitle>
            {q?.text ? <DialogDescription className="break-words whitespace-pre-wrap">{q.text}</DialogDescription> : null}
          </DialogHeader>
          <DialogFooter>
            {q?.cancel === false ? null : (
              <Button variant="secondary" onClick={() => answer(false)}>
                {tr("Cancelar")}
              </Button>
            )}
            <Button variant={kind === "error" ? "danger" : "primary"} onClick={() => answer(true)}>
              {q?.accept}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AskContext.Provider>
  );
}

// ── El cartelito que sigue al mouse en los gráficos ──────────────────────────
type Tip = {
  x: number;
  y: number;
  title: string;
  rows: [string, string, string][];
} | null;
const TipContext = createContext<{
  show: (e: MouseEvent, title: string, rows: [string, string, string][]) => void;
  hide: () => void;
}>({ show: () => {}, hide: () => {} });
/** `const tip = useTip()`; `onMouseMove={(e) => tip.show(e, título, [[color, nombre, valor]])}`, `onMouseLeave={tip.hide}`. */
export const useTip = () => useContext(TipContext);

export function TipProvider({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<Tip>(null);
  // Siempre el mismo objeto: mostrar el cartelito no vuelve a dibujar los gráficos
  const [api] = useState(() => ({
    show: (e: MouseEvent, title: string, rows: [string, string, string][]) => setTip({ x: e.clientX, y: e.clientY, title, rows }),
    hide: () => setTip(null),
  }));
  return (
    <TipContext.Provider value={api}>
      {children}
      {tip ? (
        <div
          className="pointer-events-none fixed z-[60] min-w-36 rounded-lg border border-line bg-popover px-3 py-2 text-meta text-ink shadow-[var(--sf-float)]"
          // Sin salirse de la ventana: cerca del borde se dibuja para el otro lado
          style={{
            left: Math.min(tip.x + 14, window.innerWidth - 240),
            top: Math.min(tip.y + 14, window.innerHeight - 40 - tip.rows.length * 20),
          }}
        >
          <b className="mb-1 block">{tip.title}</b>
          {tip.rows.map(([color, name, value], i) => (
            <div key={i} className="flex items-center gap-2">
              <Dot color={color} />
              <span className="flex-1 text-ink-muted">{name}</span>
              <span className="tabular-nums">{value}</span>
            </div>
          ))}
        </div>
      ) : null}
    </TipContext.Provider>
  );
}
