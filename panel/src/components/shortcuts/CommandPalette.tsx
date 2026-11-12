"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { useShortcutUi } from "@/components/shortcuts/shortcut-context";
import { listPacks } from "@/lib/api";
import { can } from "@/lib/permissions";
import { tr } from "@/i18n/text";

export function CommandPalette() {
  const router = useRouter();
  const { paletteOpen, setPaletteOpen, setShortcutsOpen, focusSearch } =
    useShortcutUi();
  const [q, setQ] = useState("");

  const packsQuery = useQuery({
    queryKey: ["packs", "palette", q],
    queryFn: () =>
      listPacks({ q: q || undefined, por_pagina: 8, pagina: 1 }),
    enabled: paletteOpen,
  });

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
      description={tr("Buscá packs o ejecutá una acción")}
      className="max-w-lg border border-line bg-popover shadow-float sm:max-w-lg"
    >
      <Command
        className="rounded-lg bg-popover text-ink"
        shouldFilter={false}
      >
        <CommandInput
          placeholder={tr("Buscar packs o acciones…")}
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
              value="packs"
              onSelect={() => go("/packs")}
              className="text-ui"
            >
              {tr("Ir a packs")}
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
                  value="crear-pack"
                  onSelect={() => go("/packs/new")}
                  className="text-ui"
                >
                  {tr("Crear pack")}
                </CommandItem>
                <CommandItem
                  value="importar-pack"
                  onSelect={() => go("/packs?importar=1")}
                  className="text-ui"
                >
                  {tr("Importar pack")}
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

          {(packsQuery.data?.items.length ?? 0) > 0 ? (
            <>
              <CommandSeparator className="bg-line" />
              <CommandGroup heading={tr("Packs")}>
                {packsQuery.data!.items.map((pack) => (
                  <CommandItem
                    key={pack.id}
                    value={`pack-${pack.name}-${pack.profile}`}
                    onSelect={() => go(`/packs/${pack.id}`)}
                    className="text-ui"
                  >
                    <span className="font-mono tabular-nums">{pack.name}</span>
                    <span className="truncate text-ink-faint">{pack.profile}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          ) : null}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
