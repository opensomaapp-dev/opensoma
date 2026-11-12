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

export type Theme = "light" | "dark";
export type Density = "compact" | "comfortable";

const THEME_KEY = "skillforge-theme";
const DENSITY_KEY = "skillforge-density";

type PreferencesContextValue = {
  theme: Theme;
  density: Density;
  sidebarCollapsed: boolean;
  setTheme: (theme: Theme) => void;
  setDensity: (density: Density) => void;
  toggleTheme: () => void;
  toggleDensity: () => void;
  toggleSidebar: () => void;
};

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle("dark", theme === "dark");
}

function applyDensity(density: Density) {
  document.documentElement.setAttribute("data-density", density);
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("light");
  const [density, setDensityState] = useState<Density>("compact");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const storedTheme = localStorage.getItem(THEME_KEY) as Theme | null;
    const nextTheme: Theme =
      storedTheme === "light" || storedTheme === "dark"
        ? storedTheme
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";

    const storedDensity = localStorage.getItem(DENSITY_KEY) as Density | null;
    const nextDensity: Density =
      storedDensity === "comfortable" ? "comfortable" : "compact";

    const storedSidebar = localStorage.getItem("skillforge-sidebar");
    setThemeState(nextTheme);
    setDensityState(nextDensity);
    setSidebarCollapsed(storedSidebar === "collapsed");
    applyTheme(nextTheme);
    applyDensity(nextDensity);
    setReady(true);
  }, []);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  }, []);

  const setDensity = useCallback((next: Density) => {
    setDensityState(next);
    localStorage.setItem(DENSITY_KEY, next);
    applyDensity(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [setTheme, theme]);

  const toggleDensity = useCallback(() => {
    setDensity(density === "compact" ? "comfortable" : "compact");
  }, [density, setDensity]);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("skillforge-sidebar", next ? "collapsed" : "expanded");
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      theme,
      density,
      sidebarCollapsed,
      setTheme,
      setDensity,
      toggleTheme,
      toggleDensity,
      toggleSidebar,
    }),
    [
      theme,
      density,
      sidebarCollapsed,
      setTheme,
      setDensity,
      toggleTheme,
      toggleDensity,
      toggleSidebar,
    ],
  );

  if (!ready) {
    return <div className="min-h-full bg-canvas" aria-hidden />;
  }

  return (
    <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
  );
}

export function usePreferences() {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error(tr("usePreferences debe usarse dentro de PreferencesProvider"));
  }
  return ctx;
}
