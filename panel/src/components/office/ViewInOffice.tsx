import Link from "next/link";
import { Building2 } from "lucide-react";
import { tr } from "@/i18n/text";

/** «Ver en la Oficina»: el botón de la pantalla de una sesión (RunLive) que la abre en la Oficina. */
export function VerEnLaOficina({ runId }: { runId: string }) {
  return (
    <Link
      href={`/office?run=${encodeURIComponent(runId)}`}
      className="inline-flex h-control items-center gap-1.5 rounded border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink hover:bg-surface-hover"
      title={tr("El equipo de esta sesión trabajando en una oficina")}
    >
      <Building2 size={16} aria-hidden /> {tr("Ver en la Oficina")}
    </Link>
  );
}
