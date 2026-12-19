import { useEffect, useRef, useState } from "react";
import { Maximize2, Minus, X } from "lucide-react";
import { tr } from "@/i18n/text";
import { pathKey, type Board } from "./data";
import { pressable } from "./ui";
import { studio } from "./studio";

/**
 * La ventanita de la Oficina: abajo a la derecha, como la del panel. Muestra en vivo el equipo de la sesión que está
 * trabajando, sin abrir el proyecto. Es un marco con la pantalla mínima del panel de ese proyecto (opensoma lo levanta
 * en segundo plano). La sesión elegida es la primera que trabaja y que la persona no cerró.
 */
export function OfficeMini({ b }: { b: Board }) {
  const [closed, setClosed] = useState<string[]>([]);
  const [small, setSmall] = useState(false);
  const [url, setUrl] = useState<{ key: string; src: string } | null>(null);
  const alive = useRef(0); // cuándo se le avisó a opensoma que se sigue mirando

  let chosen: { key: string; dir: string; run: string; title: string } | null = null;
  for (const r of b.recents) {
    const c = (b.overviewOf(r)?.current ?? []).find((x) => !closed.includes(`${pathKey(r.path)}|${x.id}`));
    if (c) {
      chosen = {
        key: `${pathKey(r.path)}|${c.id}`,
        dir: r.path,
        run: c.id,
        title: `${r.name ?? ""} · ${c.title ?? ""}`,
      };
      break;
    }
  }
  const key = chosen?.key ?? null;
  const dir = chosen?.dir;
  const run = chosen?.run;
  const have = url?.key === key;

  // Se pide la dirección al cambiar de sesión, y cada tanto para avisar que se sigue mirando (si no, opensoma apaga
  // ese panel a los 10 minutos). El tablero se vuelve a calcular cada 15 s: de ahí sale el «cada tanto».
  useEffect(() => {
    if (!key || !dir || !run || !studio?.oficinaMini) return;
    if (have && Date.now() - alive.current < 4 * 60_000) return;
    let current = true;
    studio
      .oficinaMini(dir, run)
      .catch(() => null) // sin panel: no se muestra y se vuelve a pedir
      .then((src) => {
        alive.current = Date.now();
        // El marco no se toca si la dirección es la misma: un marco que cambia se recarga
        if (current) setUrl((u) => (src ? (u?.key === key && u.src === src ? u : { key, src }) : null));
      });
    return () => {
      current = false;
    };
  }, [key, dir, run, have, b]);

  if (!chosen || !have || !url) return null;
  const open = () => studio?.open(chosen.dir, `/office?run=${encodeURIComponent(chosen.run)}`);
  const iconButton = "inline-flex size-6 items-center justify-center rounded text-ink-muted hover:bg-surface-hover hover:text-ink";
  if (small)
    return (
      <button type="button" onClick={() => setSmall(false)} className="fixed right-4 bottom-4 z-40 rounded-full border border-line bg-popover px-4 py-2 text-ui text-ink shadow-[var(--sf-float)]">
        {tr("Oficina")}
      </button>
    );
  return (
    <section aria-label={tr("Oficina de la sesión en curso")} className="fixed right-4 bottom-4 z-40 w-[360px] overflow-hidden rounded-lg border border-line bg-popover shadow-[var(--sf-float)]">
      <header className="flex items-center gap-1 px-3 py-1.5">
        <span className="min-w-0 flex-1 truncate text-meta text-ink">{chosen.title}</span>
        <button type="button" className={iconButton} title={tr("Abrir en la Oficina")} aria-label={tr("Abrir en la Oficina")} onClick={open}>
          <Maximize2 size={13} aria-hidden />
        </button>
        <button type="button" className={iconButton} title={tr("Minimizar")} aria-label={tr("Minimizar")} onClick={() => setSmall(true)}>
          <Minus size={13} aria-hidden />
        </button>
        <button type="button" className={iconButton} title={tr("Cerrar para esta sesión")} aria-label={tr("Cerrar para esta sesión")} onClick={() => setClosed((c) => [...c, chosen.key])}>
          <X size={13} aria-hidden />
        </button>
      </header>
      {/* El marco no recibe clics (la oficina mínima es para mirar): tocarla abre el proyecto en la Oficina */}
      <div title={tr("Abrir en la Oficina")} className="h-[230px] cursor-pointer" {...pressable(open)}>
        <iframe src={url.src} title={tr("Oficina de la sesión en curso")} sandbox="allow-scripts allow-same-origin" tabIndex={-1} className="pointer-events-none size-full border-0" />
      </div>
    </section>
  );
}
