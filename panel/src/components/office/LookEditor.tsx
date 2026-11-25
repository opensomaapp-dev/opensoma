"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Dices, RotateCcw, Shirt, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CLOTH_COLORS, HAIR_COLORS, SHOE_COLORS, SKINS, ensureLook, loadLightPack, person, resolveLook, type LightArt, type Look, VOS_KEY } from "@/lib/office/people";
import { vosLook } from "@/lib/office/draw";
import type { OfficeLooks } from "@/lib/hooks/office-style";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

/**
 * **Vestir al equipo** (la oficina clara): cada agente es una persona y acá se elige cómo se ve — la silueta, la ropa
 * de arriba y la de abajo, el peinado y los colores de la piel, el pelo, la ropa y el calzado. A la izquierda, el
 * equipo; al medio, la persona elegida caminando y trabajando; a la derecha, las opciones. Cada cambio se ve al
 * instante y se guarda solo en el proyecto.
 */

/** Cómo se llama cada opción del arte en la pantalla. */
const NAMES: Record<string, () => string> = {
  a: () => tr("Masculino"),
  b: () => tr("Femenino"),
  remera: () => tr("Remera"),
  camisa: () => tr("Camisa"),
  saco: () => tr("Saco"),
  buzo: () => tr("Buzo"),
  pantalon: () => tr("Pantalón"),
  short: () => tr("Short"),
  pollera: () => tr("Pollera"),
  corto: () => tr("Corto"),
  rapado: () => tr("Rapado"),
  largo: () => tr("Largo"),
  colita: () => tr("Colita"),
  melena: () => tr("Melena"),
};
const nameOf = (id: string) => NAMES[id]?.() ?? id;

/** La persona elegida, grande y parada, y al lado caminando de frente, de espaldas y festejando. */
export function Preview({ pack, look }: { pack: LightArt | null; look: Look }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(look);
  useEffect(() => {
    live.current = look;
  }, [look]);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !pack) return;
    const [cw, ch] = pack.atlas.personas.celda;
    // Cuatro poses en fila, **a su tamaño real**: el arte trae `escala` píxeles por cada píxel del juego, y estirarlo
    // más (antes había una figura al doble) lo dejaba borroso. El lienzo va a un múltiplo entero de ese tamaño (según
    // la pantalla) y sin suavizado, así cada píxel del arte cae justo.
    const art = pack.atlas.escala;
    const W = cw * 4;
    const H = ch + 6;
    const k = art * Math.max(1, Math.ceil(window.devicePixelRatio || 1));
    canvas.width = Math.round(W * k);
    canvas.height = Math.round(H * k);
    canvas.style.width = `${W * art}px`;
    canvas.style.aspectRatio = `${W} / ${H}`;
    let raf = 0;
    const shadow = (x: number, y: number, r: number) => {
      ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
      ctx.beginPath();
      ctx.ellipse(x, y, r, r / 2, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    // Parada (respirando), caminando de frente, de espaldas y festejando
    const poses = [
      { row: 1, ms: 500 },
      { row: 3, ms: 140 },
      { row: 4, ms: 140 },
      { row: 7, ms: 200 },
    ];
    const frame = (now: number) => {
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = false;
      poses.forEach((s, n) => {
        const x = cw * (n + 0.5);
        const y = H - 4;
        shadow(x, y, 8);
        person(ctx, pack, live.current, { row: s.row, col: Math.floor(now / s.ms) % 4, flip: false }, x, y);
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [pack]);
  // (sin fondo propio: va sobre el recuadro de la pantalla, con sus colores)
  return <canvas ref={ref} role="img" aria-label={tr("Cómo se ve este agente")} className="h-auto max-w-full" />;
}

function Options({ label, value, options, onPick }: { label: string; value: string | null; options: (string | null)[]; onPick: (v: string | null) => void }) {
  return (
    <div>
      <p className="mb-1 text-meta font-medium text-ink-muted">{label}</p>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            key={o ?? "ninguno"}
            type="button"
            role="radio"
            aria-checked={value === o}
            onClick={() => onPick(o)}
            className={cn("h-7 rounded border px-2.5 text-meta", value === o ? "border-accent bg-accent-tint font-medium text-accent-text" : "border-line bg-panel text-ink-muted hover:text-ink")}
          >
            {o === null ? tr("Sin pelo") : nameOf(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

function Swatches({ label, value, colors, onPick }: { label: string; value: string; colors: string[]; onPick: (v: string) => void }) {
  return (
    <div>
      <p className="mb-1 text-meta font-medium text-ink-muted">{label}</p>
      <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={label}>
        {colors.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value === c}
            aria-label={c}
            title={c}
            onClick={() => onPick(c)}
            className={cn("size-6 rounded-full border", value === c ? "border-accent ring-2 ring-accent" : "border-line")}
            // (el color es el dato: no es un color de la interfaz)
            style={{ background: c }}
          />
        ))}
        {/* Cualquier otro color */}
        <input type="color" value={value} onChange={(e) => onPick(e.target.value.toLowerCase())} aria-label={tr("Otro color para {zone}", { zone: label })} title={tr("Otro color")} className="size-7 cursor-pointer rounded border border-line bg-panel p-0.5" />
      </div>
    </div>
  );
}

/** Un aspecto al azar, con lo que tiene el arte. */
export function randomLook(atlas: LightArt["atlas"]["personas"] | null): Partial<Look> {
  const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];
  return {
    body: pick(atlas?.cuerpos ?? ["a", "b"]),
    top: pick(atlas?.arribas ?? ["camisa"]),
    bottom: pick(atlas?.abajos ?? ["pantalon"]),
    hair: pick([...(atlas?.pelos ?? ["corto"]), null]),
    skin: pick(SKINS),
    hairColor: pick(HAIR_COLORS),
    topColor: pick(CLOTH_COLORS),
    bottomColor: pick(CLOTH_COLORS),
    shoes: pick(SHOE_COLORS),
  };
}

/** Las opciones de cómo se ve una persona: silueta, peinado, ropa y colores. */
export function LookFields({ look, atlas, onChange }: { look: Look; atlas: LightArt["atlas"]["personas"] | null; onChange: (patch: Partial<Look>) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <Options label={tr("Género")} value={look.body} options={atlas?.cuerpos ?? ["a", "b"]} onPick={(v) => v && onChange({ body: v })} />
      <Swatches label={tr("Piel")} value={look.skin} colors={SKINS} onPick={(v) => onChange({ skin: v })} />
      <Options label={tr("Peinado")} value={look.hair} options={[...(atlas?.pelos ?? ["corto"]), null]} onPick={(v) => onChange({ hair: v })} />
      <Swatches label={tr("Color del pelo")} value={look.hairColor} colors={HAIR_COLORS} onPick={(v) => onChange({ hairColor: v })} />
      <Options label={tr("Ropa de arriba")} value={look.top} options={atlas?.arribas ?? ["camisa"]} onPick={(v) => v && onChange({ top: v })} />
      <Swatches label={tr("Color de arriba")} value={look.topColor} colors={CLOTH_COLORS} onPick={(v) => onChange({ topColor: v })} />
      <Options label={tr("Ropa de abajo")} value={look.bottom} options={atlas?.abajos ?? ["pantalon"]} onPick={(v) => v && onChange({ bottom: v })} />
      <Swatches label={tr("Color de abajo")} value={look.bottomColor} colors={CLOTH_COLORS} onPick={(v) => onChange({ bottomColor: v })} />
      <Swatches label={tr("Calzado")} value={look.shoes} colors={SHOE_COLORS} onPick={(v) => onChange({ shoes: v })} />
    </div>
  );
}

/** Los dos botones de abajo de la vista previa: un aspecto al azar o volver al que le toca. */
export function LookButtons({ onRandom, onReset }: { onRandom: () => void; onReset: () => void }) {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      <button type="button" onClick={onRandom} className="inline-flex h-8 items-center gap-1.5 rounded border border-line bg-panel px-3 text-meta text-ink hover:bg-surface-hover">
        <Dices size={13} aria-hidden /> {tr("Al azar")}
      </button>
      <button
        type="button"
        onClick={onReset}
        title={tr("Volver al aspecto que le toca por su nombre")}
        className="inline-flex h-8 items-center gap-1.5 rounded border border-line bg-panel px-3 text-meta text-ink hover:bg-surface-hover"
      >
        <RotateCcw size={13} aria-hidden /> {tr("Como estaba")}
      </button>
    </div>
  );
}

/**
 * La persona de un agente, parada y de cuerpo entero (como en la oficina), para las tarjetas del equipo: como la vistió
 * la persona (`saved`) o, si no, la que le toca por su nombre y su orden en el equipo (`index`). Mientras carga el arte, nada.
 */
const FIGURE_ZOOM = 1.45;

export function AgentFigure({ role, index, saved, height = 72, className }: { role: string; index: number; saved?: Partial<Look> | null; height?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [pack, setPack] = useState<LightArt | null>(null);
  useEffect(() => {
    let alive = true;
    void loadLightPack().then((p) => alive && setPack(p));
    return () => {
      alive = false;
    };
  }, []);
  const look = pack ? resolveLook(saved, role, index, pack.atlas.personas) : null;
  const key = JSON.stringify(look);
  const [cw, ch] = pack?.atlas.personas.celda ?? [3, 4];
  const width = Math.round((height * cw) / ch);
  // El arte de las personas tarda en llegar la primera vez: hasta que está dibujada se ve una silueta
  const [drawn, setDrawn] = useState<string | null>(null);
  const ready = drawn === key;
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !pack || !look) return;
    let alive = true;
    // (cada persona trae su hoja de imágenes: se espera antes de dibujarla)
    void ensureLook(pack, look).then(() => {
      if (!alive) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const k = (height / ch) * dpr;
      canvas.width = Math.round(cw * k);
      canvas.height = Math.round(ch * k);
      // (la celda del arte deja aire arriba para los brazos en alto: se la agranda un poco, con los pies abajo)
      const z = k * FIGURE_ZOOM;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(z, 0, 0, z, canvas.width / 2 - (cw / 2) * z, canvas.height - ch * z);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = "rgba(40, 60, 100, 0.18)";
      ctx.beginPath();
      ctx.ellipse(cw / 2, ch - 3, 9, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      person(ctx, pack, look, { row: 1, col: 0, flip: false }, cw / 2, ch - 3);
      setDrawn(key);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pack, key, height]);
  return (
    <span className="relative inline-flex items-end justify-center" style={{ width, height }}>
      {!ready ? <UserRound className="absolute bottom-0 animate-pulse text-ink-faint" size={Math.round(height * 0.72)} strokeWidth={1.25} aria-hidden /> : null}
      <canvas ref={ref} role="img" aria-label={tr("Cómo se ve este agente")} className={className} style={{ width, height, opacity: ready ? 1 : 0 }} />
    </span>
  );
}

export function LookEditor({
  open,
  onOpenChange,
  roles,
  looks,
  onSave,
  initialRole = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Los roles del equipo, en su orden (de ahí sale el aspecto por defecto de cada uno). */
  roles: string[];
  looks: OfficeLooks;
  onSave: (role: string, look: Partial<Look> | null) => Promise<void>;
  initialRole?: string | null;
}) {
  const [pack, setPack] = useState<LightArt | null>(null);
  const [picked, setPicked] = useState<string | null>(initialRole);
  // Lo que se va eligiendo antes de que el guardado vuelva (así la persona cambia al instante)
  const [draft, setDraft] = useState<OfficeLooks>({});
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void loadLightPack().then((p) => alive && setPack(p));
    return () => {
      alive = false;
    };
  }, [open]);
  // (Vos, la persona, va primero en la lista: también se viste)
  const all = useMemo(() => [VOS_KEY, ...roles.filter((r) => r !== VOS_KEY)], [roles]);
  const role = picked && all.includes(picked) ? picked : (all[1] ?? all[0] ?? null);
  const atlas = pack?.atlas.personas ?? null;
  const lookOf = useMemo(() => (r: string) => (r === VOS_KEY ? vosLook(null, { [VOS_KEY]: draft[r] === undefined ? looks[r] : draft[r] }, null) : resolveLook(draft[r] === undefined ? looks[r] : draft[r], r, Math.max(0, roles.indexOf(r)), atlas)), [draft, looks, roles, atlas]);
  if (!role) return null;
  const look = lookOf(role);
  const change = (patch: Partial<Look> | null) => {
    const next = patch === null ? null : { ...look, ...patch };
    setDraft((d) => ({ ...d, [role]: next ?? {} }));
    void onSave(role, next).catch((err) => toast.error(err instanceof Error ? err.message : tr("No se pudo guardar")));
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-[min(1080px,calc(100vw-2rem))] max-w-none overflow-auto sm:max-w-none">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shirt size={16} className="text-accent" aria-hidden /> {tr("Vestir al equipo")}
          </DialogTitle>
          <DialogDescription>{tr("Elegí cómo se ve cada agente en la oficina. Se guarda en el proyecto: lo ves igual en todas las sesiones.")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 md:grid-cols-[200px_minmax(0,1fr)_minmax(0,1.1fr)]">
          {/* El equipo */}
          <ul className="flex max-h-[60vh] flex-row gap-1 overflow-auto md:flex-col" aria-label={tr("Agentes del equipo")}>
            {all.map((r) => (
              <li key={r}>
                <button
                  type="button"
                  aria-pressed={r === role}
                  onClick={() => setPicked(r)}
                  className={cn("flex w-full items-center gap-2 rounded border px-2 py-1.5 text-left text-ui", r === role ? "border-accent bg-accent-tint text-accent-text" : "border-line bg-panel text-ink hover:bg-surface-hover")}
                >
                  <span className="size-3 shrink-0 rounded-full border border-line" style={{ background: lookOf(r).topColor }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{r === VOS_KEY ? tr("Vos") : r}</span>
                </button>
              </li>
            ))}
          </ul>
          {/* Cómo se ve */}
          <div className="flex flex-col items-center gap-3 rounded border border-line bg-surface p-3">
            <Preview pack={pack} look={look} />
            <LookButtons onRandom={() => change(randomLook(atlas))} onReset={() => change(null)} />
          </div>
          {/* Las opciones */}
          <LookFields look={look} atlas={atlas} onChange={change} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
