"use client";

import { usePathname } from "next/navigation";
import { Boxes, FileCode2 } from "lucide-react";
import { SectionLayout } from "@/components/layout/SectionTabs";
import { tr } from "@/i18n/text";

/** Proyecto: los packs (agentes, skills, rules) y las plantillas de la biblioteca. */
const TABS = [
  { href: "/packs", label: tr("Packs"), icon: Boxes },
  { href: "/templates", label: tr("Plantillas"), icon: FileCode2 },
];

export default function ProyectoLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Dentro de un pack ya hay su propia navegación (Detalle · Agentes · Skills · Rules)
  if (pathname !== "/packs" && pathname !== "/templates") return children;
  return (
    <SectionLayout tabs={TABS} label={tr("Secciones del proyecto")}>
      {children}
    </SectionLayout>
  );
}
