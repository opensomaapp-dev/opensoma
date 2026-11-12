"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

type PackSubnavProps = {
  packId: string;
  packName: string;
};

const TABS = [
  { key: "detalle", label: tr("Detalle"), href: (id: string) => `/packs/${id}` },
  {
    key: "agentes",
    label: tr("Agentes"),
    href: (id: string) => `/packs/${id}/agents`,
  },
  {
    key: "skills",
    label: tr("Skills"),
    href: (id: string) => `/packs/${id}/skills`,
  },
  {
    key: "rules",
    label: tr("Rules"),
    href: (id: string) => `/packs/${id}/rules`,
  },
] as const;

export function PackSubnav({ packId, packName }: PackSubnavProps) {
  const pathname = usePathname();

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line bg-surface-sunk px-4 py-2">
      <p className="font-mono text-ui font-medium tabular-nums text-accent-text">
        {packName}
      </p>
      <nav className="flex items-center gap-1" aria-label={tr("Secciones del pack")}>
        {TABS.map((tab) => {
          const href = tab.href(packId);
          const active =
            tab.key === "detalle"
              ? pathname === href || pathname === `${href}/edit`
              : pathname === href ||
                pathname.startsWith(`${href}/`);
          return (
            <Link
              key={tab.key}
              href={href}
              className={cn(
                "inline-flex h-7 items-center rounded px-2 text-ui transition-opacity duration-100",
                active
                  ? "bg-accent-tint font-medium text-accent-text"
                  : "text-ink-muted hover:bg-surface-hover hover:text-ink",
              )}
              aria-current={active ? "page" : undefined}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
