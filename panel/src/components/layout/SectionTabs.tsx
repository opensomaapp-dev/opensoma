"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type SectionTab = { href: string; label: string; icon: LucideIcon };

/** Pestañas de una sección del menú (Configuración, Proyecto): cada una es su propia pantalla. */
export function SectionTabs({ tabs, label }: { tabs: SectionTab[]; label: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="flex shrink-0 items-stretch gap-1 overflow-x-auto border-b border-line bg-canvas px-4">
      {tabs.map(({ href, label: text, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-3 text-ui transition-colors",
              active ? "border-accent font-medium text-ink" : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            <Icon size={15} aria-hidden /> {text}
          </Link>
        );
      })}
    </nav>
  );
}

/** Una sección con pestañas arriba y la pantalla abajo (ocupando el resto del alto). */
export function SectionLayout({ tabs, label, children }: { tabs: SectionTab[]; label: string; children: React.ReactNode }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <SectionTabs tabs={tabs} label={label} />
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}
