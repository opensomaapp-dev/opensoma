"use client";

import { SectionLayout } from "@/components/layout/SectionTabs";
import { TeamsPage } from "@/components/teams/TeamsPage";
import { TEAM_TABS } from "@/components/teams/tabs";
import { tr } from "@/i18n/text";

export default function EquiposPage() {
  return (
    <SectionLayout tabs={TEAM_TABS} label={tr("Secciones de Equipos")}>
      <TeamsPage />
    </SectionLayout>
  );
}
