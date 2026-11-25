"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Brain, Building2, ChartNoAxesGantt, Code2, FileText, Layers, LayoutDashboard, MessagesSquare, PanelLeft, Play, Settings, Sparkles, Users, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { usePreferences } from "./preferences-provider";
import { BrandMark } from "./BrandMark";
import { tr } from "@/i18n/text";

// `key`: su texto en los diccionarios (messages/<idioma>.json → Sidebar.items)
type Item = { href: string; key: string; icon: LucideIcon; match: (p: string) => boolean };
const under = (p: string, ...bases: string[]) => bases.some((h) => p === h || p.startsWith(`${h}/`));

/** El menú en grupos: el trabajo de todos los días, los equipos y la configuración (que se toca una vez). */
const GROUPS: { title: "work" | "teams" | null; items: Item[] }[] = [
  { title: null, items: [{ href: "/home", key: "home", icon: LayoutDashboard, match: (p) => under(p, "/home") }] },
  {
    title: "work",
    items: [
      // Las sesiones viven en /sessions y /sessions/<sesión> (el editor y el arquitecto son de "Equipos")
      { href: "/sessions", key: "sessions", icon: Play, match: (p) => p === "/sessions" || (p.startsWith("/sessions/") && !under(p, "/teams/build", "/teams/architect")) },
      { href: "/tasks", key: "tasks", icon: ChartNoAxesGantt, match: (p) => under(p, "/tasks", "/board") },
      { href: "/specs", key: "specs", icon: FileText, match: (p) => under(p, "/specs") },
      { href: "/memory", key: "memory", icon: Brain, match: (p) => under(p, "/memory") },
      { href: "/code", key: "code", icon: Code2, match: (p) => under(p, "/code") },
      { href: "/chat", key: "chat", icon: MessagesSquare, match: (p) => under(p, "/chat") },
      { href: "/observability", key: "observability", icon: Activity, match: (p) => under(p, "/observability") },
      { href: "/office", key: "office", icon: Building2, match: (p) => under(p, "/office") },
      // Este proyecto en todas las PCs de la cuenta
      { href: "/floors", key: "floors", icon: Layers, match: (p) => under(p, "/floors") },
    ],
  },
  {
    title: "teams",
    items: [
      // Equipos incluye sus packs y plantillas (pestañas de la misma sección)
      { href: "/teams", key: "teams", icon: Users, match: (p) => (under(p, "/teams") && !under(p, "/teams/architect")) || under(p, "/packs", "/templates") },
      { href: "/teams/architect", key: "architect", icon: Sparkles, match: (p) => under(p, "/teams/architect") },
    ],
  },
  {
    title: null,
    items: [
      {
        href: "/settings",
        key: "settings",
        icon: Settings,
        match: (p) => under(p, "/settings", "/welcome", "/consoles", "/integrations", "/tools", "/keys", "/mobile", "/phone"),
      },
    ],
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const { sidebarCollapsed, toggleSidebar } = usePreferences();
  const t = useTranslations("Sidebar");

  return (
    <aside
      className={cn(
        "flex h-full shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-100 motion-reduce:transition-none",
        sidebarCollapsed ? "w-14" : "w-sidebar",
      )}
      aria-label={t("nav")}
    >
      <div
        className={cn(
          "flex h-topbar items-center border-b border-sidebar-border px-3",
          sidebarCollapsed ? "justify-center" : "justify-between gap-2",
        )}
      >
        {!sidebarCollapsed && (
          <Link href="/" className="flex min-w-0 items-center gap-2 text-sidebar-accent-foreground" title={tr("opensoma")}>
            <BrandMark />
            <span className="truncate text-[15px] font-semibold leading-[22px] tracking-tight">{tr("opensoma")}</span>
          </Link>
        )}
        <button
          type="button"
          onClick={toggleSidebar}
          className="inline-flex size-8 items-center justify-center rounded text-sidebar-foreground transition-opacity duration-100 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
          aria-label={sidebarCollapsed ? t("expand") : t("collapse")}
          title={sidebarCollapsed ? t("expand") : t("collapse")}
        >
          <PanelLeft size={16} aria-hidden />
        </button>
      </div>

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-2">
        {GROUPS.map((g, gi) => (
          <div key={gi} className={cn("flex flex-col gap-1", gi > 0 && "mt-3", g.title === null && gi === GROUPS.length - 1 && "mt-auto border-t border-sidebar-border pt-2")}>
            {g.title && !sidebarCollapsed ? (
              <p className="px-2 pb-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-sidebar-foreground/70">{t(`groups.${g.title}`)}</p>
            ) : g.title ? (
              <div className="mx-2 border-t border-sidebar-border" aria-hidden />
            ) : null}
            {g.items.map(({ href, key, icon: Icon, match }) => {
              const active = match(pathname);
              const label = t(`items.${key}`);
              return (
                <Link
                  key={href}
                  href={href}
                  title={label}
                  className={cn(
                    "flex h-8 items-center gap-2 rounded px-2 text-ui transition-opacity duration-100",
                    sidebarCollapsed && "justify-center px-0",
                    active
                      ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                      : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  )}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon size={16} aria-hidden className="shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{label}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {!sidebarCollapsed && (
        <p className="border-t border-sidebar-border px-3 py-3 text-meta text-sidebar-foreground">
          {tr("opensoma · local")}
        </p>
      )}
    </aside>
  );
}
