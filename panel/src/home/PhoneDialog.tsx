import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { intlLocale, tr } from "@/i18n/text";
import { phoneTag } from "./Header";
import { Faint, Pill } from "./ui";
import { reason, studio, type PhoneState } from "./studio";

type Code = { qr: string; codigo: string; vence: number };
type Props = {
  onClose: () => void;
  state: PhoneState | null;
  onState: (s: PhoneState | null) => void;
};

/**
 * Vincular el celular sin abrir un proyecto (lo mismo que Mobile en el panel): el código QR, que dura unos minutos y
 * sirve una sola vez. opensoma lo dibuja (`studio.movil.qr`).
 */
export function PhoneDialog({ open, ...props }: Props & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent className="sm:max-w-md">{open ? <Body {...props} /> : null}</DialogContent>
    </Dialog>
  );
}

// Lo de adentro vive solo mientras el diálogo está abierto: cada vez que se abre arranca de cero y pide un código
function Body({ onClose, state, onState }: Props) {
  const [code, setCode] = useState<Code | null>(null);
  const [message, setMessage] = useState("");
  const [left, setLeft] = useState(0);
  // Cuántos celulares había cuando se pidió el código: si después hay más, se vinculó uno
  const [before, setBefore] = useState<number | null>(null);
  const busy = useRef(false);
  const phones = state?.celulares ?? [];
  const connected = state?.estado === "conectado";
  const linked = before !== null && phones.length > before;

  const generate = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const s = await studio?.movil?.estado().catch(() => null);
      onState(s ?? null);
      setCode(null);
      setBefore(s?.celulares?.length ?? 0);
      if (s?.estado !== "conectado") return setMessage(s?.error ? tr("No hay conexión con el puente: {error}", { error: s.error }) : tr("No hay conexión con el puente. Revisá internet; opensoma reintenta solo."));
      setMessage(tr("Generando el código…"));
      setCode(await studio!.movil!.qr!());
      setMessage("");
    } catch (err) {
      setMessage(tr("No se pudo generar el código: {error}", { error: reason(err) }));
    } finally {
      busy.current = false;
    }
  }, [onState]);

  // Al abrir, y cuando vuelve la conexión con el puente y todavía no hay código
  const hasCode = code !== null;
  useEffect(() => {
    if (hasCode) return;
    // (en el próximo turno: pedir el código cambia lo que se ve, y eso no va adentro del efecto)
    const soon = setTimeout(generate, 0);
    return () => clearTimeout(soon);
  }, [connected, hasCode, generate]);

  // La cuenta regresiva del código (se frena cuando se vinculó uno: no pisa el «¡Listo!»)
  useEffect(() => {
    if (!code || linked) return;
    const tick = () => setLeft(Math.max(0, Math.round((code.vence - Date.now()) / 1000)));
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [code, linked]);

  const expired = hasCode && !left && !linked;
  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2.5">
          {tr("Vincular un celular")}
          <Pill tone={connected ? "ok" : "mal"}>{phoneTag(state)}</Pill>
        </DialogTitle>
        <DialogDescription>{tr("En la app de opensoma tocá «Permitir la cámara» y apuntá a este código. Si ya tenés otra PC vinculada: PCs → Vincular otra PC.")}</DialogDescription>
      </DialogHeader>
      <div className="flex min-h-72 flex-col items-center justify-center gap-2">
        {code ? (
          <>
            {/* El código es blanco y negro siempre: así lo lee la cámara, también en modo oscuro */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={code.qr} alt={tr("Código QR para vincular el celular")} width={280} height={280} className={cn("rounded bg-white p-2", expired && "opacity-25")} />
            <code className="font-mono text-meta text-ink-muted">{code.codigo}</code>
          </>
        ) : (
          <Faint className="text-center">{message}</Faint>
        )}
      </div>
      <Faint className="text-center">
        {linked
          ? tr("¡Listo! El celular quedó vinculado.")
          : !code
            ? ""
            : left
              ? tr("El código vence en {time} y sirve una sola vez.", {
                  time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`,
                })
              : tr("El código venció: generá otro.")}
      </Faint>
      <div>
        <h3 className="mb-1.5 text-ui font-semibold text-ink">{tr("Celulares vinculados")}</h3>
        <ul className="grid gap-1 text-ui text-ink">
          {phones.length ? (
            phones.map((c) => (
              <li key={c.id}>
                <b>{c.nombre}</b> ·{" "}
                {tr("desde el {date}", {
                  date: new Date(c.desde).toLocaleDateString(intlLocale()),
                })}
              </li>
            ))
          ) : (
            <li className="text-ink-faint">{tr("Todavía no vinculaste ningún celular.")}</li>
          )}
        </ul>
      </div>
      <DialogFooter>
        <Button variant="secondary" onClick={generate}>
          {tr("Generar otro código")}
        </Button>
        <Button onClick={onClose}>{tr("Listo")}</Button>
      </DialogFooter>
    </>
  );
}
