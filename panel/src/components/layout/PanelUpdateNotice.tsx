"use client";

import { useEffect } from "react";
import { toast } from "sonner";
import { tr } from "@/i18n/text";

/**
 * Cuando opensoma termina de armar una versión nueva del panel (opensoma se actualizó), un aviso abajo —sin bloquear—
 * ofrece usarla ya. Si no, se usa sola la próxima vez que se abra opensoma.
 */
export function PanelUpdateNotice() {
  useEffect(() => {
    const api = typeof window !== "undefined" ? window.studio?.panelNuevo : undefined;
    if (!api) return;
    const show = () =>
      toast(tr("Hay una versión nueva del panel"), {
        id: "panel-nuevo",
        description: tr("Ya está lista. Tarda unos segundos (si estás escribiendo algo, terminalo antes)."),
        duration: Infinity,
        action: { label: tr("Usar ahora"), onClick: () => void api.usar() },
        cancel: { label: tr("Después"), onClick: () => {} },
      });
    void api.hay().then((yes) => yes && show());
    return api.onListo(show);
  }, []);
  return null;
}
