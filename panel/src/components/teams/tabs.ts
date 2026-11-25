import { Boxes, FileCode2, Users } from "lucide-react";
import type { SectionTab } from "@/components/layout/SectionTabs";
import { tr } from "@/i18n/text";

/** Las pestañas de Equipos: el equipo del proyecto, los packs (de dónde salen los agentes) y las plantillas. */
export const TEAM_TABS: SectionTab[] = [
  { href: "/teams", label: tr("Equipo"), icon: Users },
  { href: "/packs", label: tr("Packs"), icon: Boxes },
  { href: "/templates", label: tr("Plantillas"), icon: FileCode2 },
];
