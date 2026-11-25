"use client";

import { usePathname } from "next/navigation";
import { SectionLayout } from "@/components/layout/SectionTabs";
import { TEAM_TABS } from "@/components/teams/tabs";
import { tr } from "@/i18n/text";

/** Packs y Plantillas son pestañas de Equipos (junto con el equipo): acá, las mismas pestañas arriba. */
export default function ProyectoLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Dentro de un pack, la pantalla es toda del pack (se vuelve con «Packs»)
  if (pathname !== "/packs" && pathname !== "/templates") return children;
  return (
    <SectionLayout tabs={TEAM_TABS} label={tr("Secciones de Equipos")}>
      {children}
    </SectionLayout>
  );
}
