import { Suspense } from "react";
import { TeamsPage } from "@/components/teams/TeamsPage";

export default function EquiposPage() {
  // (lee la dirección: ?nuevo=1 / ?importar=1, de la paleta de comandos)
  return (
    <Suspense fallback={null}>
      <TeamsPage />
    </Suspense>
  );
}
