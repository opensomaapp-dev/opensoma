"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { tr } from "@/i18n/text";

type ShortcutUi = {
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
  focusSearch: () => void;
  registerSearchFocus: (fn: (() => void) | null) => void;
};

const ShortcutUiContext = createContext<ShortcutUi | null>(null);

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return Boolean(target.closest("[role='textbox'], [data-slot='command-input']"));
}

export function ShortcutProvider({ children }: { children: ReactNode }) {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const searchFocusRef = useState<{ current: (() => void) | null }>({
    current: null,
  })[0];

  const registerSearchFocus = useCallback((fn: (() => void) | null) => {
    searchFocusRef.current = fn;
  }, [searchFocusRef]);

  const focusSearch = useCallback(() => {
    searchFocusRef.current?.();
    const el =
      (document.getElementById("packs-search") as HTMLInputElement | null) ??
      (document.getElementById("global-search") as HTMLInputElement | null);
    el?.focus();
    el?.select();
  }, [searchFocusRef]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const meta = e.metaKey || e.ctrlKey;
      const typing = isTypingTarget(e.target);

      if (meta && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(true);
        return;
      }

      if (e.key === "?" && !typing && !meta) {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }

      if (e.key === "/" && !typing && !meta) {
        e.preventDefault();
        focusSearch();
        return;
      }

      if (e.key === "Escape") {
        if (paletteOpen) {
          e.preventDefault();
          setPaletteOpen(false);
          return;
        }
        if (shortcutsOpen) {
          e.preventDefault();
          setShortcutsOpen(false);
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [focusSearch, paletteOpen, shortcutsOpen]);

  const value = useMemo(
    () => ({
      paletteOpen,
      setPaletteOpen,
      shortcutsOpen,
      setShortcutsOpen,
      focusSearch,
      registerSearchFocus,
    }),
    [
      paletteOpen,
      shortcutsOpen,
      focusSearch,
      registerSearchFocus,
    ],
  );

  return (
    <ShortcutUiContext.Provider value={value}>{children}</ShortcutUiContext.Provider>
  );
}

export function useShortcutUi() {
  const ctx = useContext(ShortcutUiContext);
  if (!ctx) throw new Error(tr("useShortcutUi requiere ShortcutProvider"));
  return ctx;
}

export { isTypingTarget };
