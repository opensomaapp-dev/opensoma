"use client";

import { OfficeCanvas } from "./OfficeCanvas";
import { useOffice } from "@/lib/hooks/use-office";
import { tr } from "@/i18n/text";

/**
 * La oficina de una sesión, sola y a todo el ancho: sin barra, sin ventanas y sin nada para tocar. Es lo que muestra
 * el inicio de opensoma en su ventanita (un marco con la pantalla `/mini?run=<id>`), para ver al equipo trabajando sin
 * abrir el proyecto. Sigue la sesión en vivo, como la ventanita del panel (`OfficeFloating.tsx`).
 */
export function OficinaMini({ runId }: { runId: string }) {
  const office = useOffice({ kind: "vivo", runId });
  return (
    <div className="flex h-full w-full items-center justify-center overflow-hidden bg-panel">
      {office.world ? <OfficeCanvas world={office.world} compact label={tr("Oficina de la sesión {title}", { title: office.world.title })} /> : null}
    </div>
  );
}
