import { OpensomaRepo } from "@/components/project/OpensomaRepo";

/** Configuración → Repositorio: a qué repositorio de opensoma fue este proyecto (se conecta solo). */
export default function RepositoryRoute() {
  return (
    <div className="h-full overflow-y-auto p-4">
      <div className="mx-auto max-w-[640px] space-y-6 rounded-lg border border-line bg-panel p-4">
        <OpensomaRepo />
      </div>
    </div>
  );
}
