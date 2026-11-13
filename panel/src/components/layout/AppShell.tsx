"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { PreferencesProvider } from "./preferences-provider";
import { ConsoleProvider } from "@/components/consoles/ConsoleSessions";
import { PanelUpdateNotice } from "./PanelUpdateNotice";
import { OficinaFlotante } from "@/components/office/OfficeFloating";

// El título de la barra de cada pantalla: su clave en los diccionarios (messages/<idioma>.json → Titles)
const TITLES: Record<string, string> = {
  "/packs": "packs",
  "/settings": "settings",
  "/sessions": "sessions",
  "/teams": "teams",
  "/observability": "observability",
  "/integrations": "integrations",
  "/tasks": "tasks",
  "/memory": "memory",
  "/chat": "chat",
  "/templates": "templates",
  "/consoles": "consoles",
  "/office": "office",
  "/floors": "floors",
  "/teams/build": "teamBuild",
  "/mobile": "mobile",
  "/home": "home",
  "/welcome": "welcome",
  "/teams/architect": "architect",
  "/code": "code",
  "/packs/new": "packNew",
};

function titleKey(pathname: string) {
  if (TITLES[pathname]) return TITLES[pathname];
  if (/^\/sessions\/[^/]+\/revision$/.test(pathname)) return "revision";
  if (pathname.startsWith("/sessions/")) return "session";
  if (pathname.endsWith("/edit")) return "packEdit";
  if (pathname.endsWith("/skills/new")) return "skillNew";
  if (pathname.endsWith("/rules/new")) return "ruleNew";
  if (/\/skills\/[^/]+$/.test(pathname) && !pathname.endsWith("/skills")) return "skillEdit";
  if (/\/rules\/[^/]+$/.test(pathname) && !pathname.endsWith("/rules")) return "ruleEdit";
  if (pathname.endsWith("/skills")) return "skills";
  if (pathname.endsWith("/rules")) return "rules";
  if (pathname.startsWith("/packs/")) return "pack";
  return "app";
}

function AppChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const t = useTranslations("Titles");
  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-canvas">
      <Sidebar />
      <PanelUpdateNotice />
      <OficinaFlotante />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar title={t(titleKey(pathname))} />
        <div className="min-h-0 flex-1 overflow-hidden">
          {/* Sesiones de consola (pantalla Consolas): siguen abiertas mientras se navega */}
          <ConsoleProvider>{children}</ConsoleProvider>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <PreferencesProvider>
      <AppChrome>{children}</AppChrome>
    </PreferencesProvider>
  );
}
