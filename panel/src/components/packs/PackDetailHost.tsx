"use client";

import { useEffect, useState } from "react";
import { PackDetail } from "@/components/packs/PackDetail";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { tr } from "@/i18n/text";

type PackDetailHostProps = {
  packId: string | null;
  onClose: () => void;
};

/** Panel 360px ≥1280px; Sheet en viewports menores. */
export function PackDetailHost({ packId, onClose }: PackDetailHostProps) {
  const [wide, setWide] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const apply = () => setWide(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (!packId) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable=true]")) return;
      onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [packId, onClose]);

  if (!packId) return null;

  if (wide) {
    return (
      <aside
        className="flex h-full w-detail shrink-0 flex-col border-l border-line bg-panel"
        aria-label={tr("Detalle del pack")}
      >
        <PackDetail packId={packId} variant="panel" onClose={onClose} />
      </aside>
    );
  }

  return (
    <Sheet
      open={!!packId}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-full max-w-[360px] gap-0 border-line bg-panel p-0 shadow-float sm:max-w-[360px]"
        showCloseButton={false}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{tr("Detalle del pack")}</SheetTitle>
        </SheetHeader>
        <PackDetail packId={packId} variant="panel" onClose={onClose} />
      </SheetContent>
    </Sheet>
  );
}
