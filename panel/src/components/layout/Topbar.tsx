"use client";

import { Moon, Search, Sun, Rows3 } from "lucide-react";
import { usePreferences } from "./preferences-provider";
import { useShortcutUi } from "@/components/shortcuts/shortcut-context";
import { tr } from "@/i18n/text";

type TopbarProps = {
  title: string;
};

export function Topbar({ title }: TopbarProps) {
  const { theme, density, toggleTheme, toggleDensity } = usePreferences();
  const { setPaletteOpen } = useShortcutUi();

  return (
    <header className="flex h-topbar shrink-0 items-center gap-4 border-b border-line bg-surface-sunk px-4">
      <h1 className="min-w-0 flex-1 truncate text-[22px] font-semibold leading-7 text-ink">
        {title}
      </h1>

      <div className="flex items-center gap-2">
        <label className="relative hidden sm:block">
          <span className="sr-only">{tr("Buscar")}</span>
          <Search
            size={16}
            aria-hidden
            className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-ink-faint"
          />
          <input
            id="global-search"
            type="search"
            placeholder="java, backend-java-feature"
            className="h-control w-56 rounded border border-line-strong bg-surface pl-8 pr-3 text-ui text-ink placeholder:text-ink-faint"
            aria-keyshortcuts="/"
            onFocus={() => setPaletteOpen(true)}
            onClick={() => setPaletteOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                setPaletteOpen(true);
              }
            }}
            readOnly
          />
        </label>

        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="inline-flex h-control items-center gap-1.5 rounded border border-line-strong bg-surface px-2 text-ui text-ink-muted transition-opacity duration-100 hover:bg-surface-hover hover:text-ink sm:hidden"
          aria-label={tr("Abrir paleta de comandos")}
        >
          <Search size={16} aria-hidden />
        </button>

        <button
          type="button"
          onClick={toggleDensity}
          className="inline-flex h-control items-center gap-1.5 rounded border border-line-strong bg-surface px-2 text-ui text-ink-muted transition-opacity duration-100 hover:bg-surface-hover hover:text-ink"
          aria-pressed={density === "comfortable"}
          title={
            density === "compact"
              ? tr("Cambiar a densidad cómoda")
              : tr("Cambiar a densidad compacta")
          }
        >
          <Rows3 size={16} aria-hidden />
          <span className="hidden md:inline">
            {density === "compact" ? tr("Compacto") : tr("Cómodo")}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex size-8 items-center justify-center rounded border border-line-strong bg-surface text-ink-muted transition-opacity duration-100 hover:bg-surface-hover hover:text-ink"
          aria-label={theme === "dark" ? tr("Cambiar a modo claro") : tr("Cambiar a modo oscuro")}
          title={theme === "dark" ? tr("Modo claro") : tr("Modo oscuro")}
        >
          {theme === "dark" ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}
        </button>
      </div>
    </header>
  );
}
