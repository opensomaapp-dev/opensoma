"use client";

import { GitBranch, KeyRound, Palette, Plug, Smartphone, Sparkles, SquareTerminal } from "lucide-react";
import { SectionLayout } from "@/components/layout/SectionTabs";
import { tr } from "@/i18n/text";

/** Configuración: lo que se prepara una vez (herramientas de IA, integraciones, claves, celular y apariencia). */
const TABS = [
  { href: "/welcome", label: tr("Herramientas de IA"), icon: Sparkles },
  { href: "/consoles", label: tr("Consolas"), icon: SquareTerminal },
  { href: "/integrations", label: tr("Integraciones"), icon: Plug },
  { href: "/keys", label: tr("Claves"), icon: KeyRound },
  { href: "/mobile", label: tr("Mobile"), icon: Smartphone },
  { href: "/repository", label: tr("Repositorio"), icon: GitBranch },
  { href: "/settings", label: tr("Apariencia"), icon: Palette },
];

export default function ConfigLayout({ children }: { children: React.ReactNode }) {
  return (
    <SectionLayout tabs={TABS} label={tr("Secciones de configuración")}>
      {children}
    </SectionLayout>
  );
}
