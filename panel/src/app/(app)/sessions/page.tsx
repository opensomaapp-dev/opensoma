import { Suspense } from "react";
import { RunsPage } from "@/components/runs/RunsPage";

export default function EquipoPage() {
  // RunsPage lee ?tarea= (la tarea del proyecto desde la que se lanza la sesión)
  return (
    <Suspense>
      <RunsPage />
    </Suspense>
  );
}
