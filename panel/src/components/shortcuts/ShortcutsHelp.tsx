"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useShortcutUi } from "@/components/shortcuts/shortcut-context";
import { tr } from "@/i18n/text";

const ROWS: { keys: string; action: string }[] = [
  { keys: "/", action: tr("Enfocar el buscador") },
  { keys: "⌘/Ctrl+K", action: tr("Abrir la paleta de comandos") },
  { keys: "j / k · ↑ ↓", action: tr("Mover entre filas del listado") },
  { keys: "Enter", action: tr("Abrir la fila enfocada") },
  { keys: "x", action: tr("Marcar el checkbox de la fila") },
  { keys: "Esc", action: tr("Cerrar panel, modal o edición") },
  { keys: "⌘/Ctrl+Enter", action: tr("Enviar el formulario enfocado") },
  { keys: "?", action: tr("Mostrar esta lista de atajos") },
];

export function ShortcutsHelp() {
  const { shortcutsOpen, setShortcutsOpen } = useShortcutUi();

  return (
    <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
      <DialogContent className="max-w-md border border-line bg-popover p-0 shadow-float sm:max-w-md">
        <DialogHeader className="border-b border-line px-4 py-3">
          <DialogTitle className="text-[15px] font-medium leading-[22px] text-ink">
            {tr("Atajos de teclado")}
          </DialogTitle>
          <DialogDescription className="text-meta text-ink-faint">
            {tr("No se disparan con el foco en un input, salvo Esc y ⌘/Ctrl+Enter.")}
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-0 px-4 py-2">
          {ROWS.map((row) => (
            <li
              key={row.keys}
              className="flex items-baseline justify-between gap-4 border-b border-line py-2 last:border-0"
            >
              <span className="text-ui text-ink">{row.action}</span>
              <kbd className="shrink-0 font-mono text-meta tabular-nums text-ink-muted">
                {row.keys}
              </kbd>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
