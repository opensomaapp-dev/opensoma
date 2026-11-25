"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import { useShortcutUi } from "@/components/shortcuts/shortcut-context";
import { can } from "@/lib/permissions";
import { tr } from "@/i18n/text";

export function CommandPalette() {
  const router = useRouter();
  const { paletteOpen, setPaletteOpen, setShortcutsOpen, focusSearch } =
    useShortcutUi();
  const [q, setQ] = useState("");

  useEffect(() => {
    if (!paletteOpen) setQ("");
  }, [paletteOpen]);

  function go(href: string) {
    setPaletteOpen(false);
    router.push(href);
  }

  return (
    <CommandDialog
      open={paletteOpen}
      onOpenChange={setPaletteOpen}
      title={tr("Paleta de comandos")}
      description={tr("Ejecutá una acción")}
      className="max-w-lg border border-line bg-popover shadow-float sm:max-w-lg"
    >
      <Command
        className="rounded-lg bg-popover text-ink"
        shouldFilter={false}
      >
        <CommandInput
          placeholder={tr("Buscar acciones…")}
          value={q}
          onValueChange={setQ}
          className="text-ui text-ink placeholder:text-ink-faint"
        />
        <CommandList className="max-h-80">
          <CommandEmpty className="py-6 text-center text-ui text-ink-faint">
            {tr("Ningún resultado")}
          </CommandEmpty>

          <CommandGroup heading={tr("Navegación")}>
            <CommandItem
              value="equipos"
              onSelect={() => go("/teams")}
              className="text-ui"
            >
              {tr("Ir a equipos")}
              <CommandShortcut className="font-mono text-meta text-ink-faint">
                {tr("G P")}
              </CommandShortcut>
            </CommandItem>
            <CommandItem
              value="configuracion"
              onSelect={() => go("/settings")}
              className="text-ui"
            >
              {tr("Ir a configuración")}
            </CommandItem>
            {can("pack:create") ? (
              <>
                <CommandItem
                  value="nuevo-equipo"
                  onSelect={() => go("/teams?nuevo=1")}
                  className="text-ui"
                >
                  {tr("Nuevo equipo")}
                </CommandItem>
                <CommandItem
                  value="importar-equipo"
                  onSelect={() => go("/teams?importar=1")}
                  className="text-ui"
                >
                  {tr("Importar equipo")}
                </CommandItem>
              </>
            ) : null}
            <CommandItem
              value="buscar"
              onSelect={() => {
                setPaletteOpen(false);
                focusSearch();
              }}
              className="text-ui"
            >
              {tr("Enfocar búsqueda")}
              <CommandShortcut className="font-mono text-meta text-ink-faint">
                /
              </CommandShortcut>
            </CommandItem>
            <CommandItem
              value="atajos"
              onSelect={() => {
                setPaletteOpen(false);
                setShortcutsOpen(true);
              }}
              className="text-ui"
            >
              {tr("Ver atajos")}
              <CommandShortcut className="font-mono text-meta text-ink-faint">
                ?
              </CommandShortcut>
            </CommandItem>
          </CommandGroup>

        </CommandList>
      </Command>
    </CommandDialog>
  );
}
