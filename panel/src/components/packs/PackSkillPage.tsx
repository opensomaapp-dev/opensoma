"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { PackFileEditor } from "@/components/packs/PackFileEditor";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Skeleton } from "@/components/ui/skeleton";
import { getPack } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { tr } from "@/i18n/text";

export function PackSkillPage({
  packId,
  skillId,
}: {
  packId: string;
  skillId: string;
}) {
  const router = useRouter();
  const packQuery = useQuery({
    queryKey: ["pack", packId],
    queryFn: () => getPack(packId),
  });

  if (packQuery.isLoading) {
    return (
      <div className="p-4">
        <Skeleton className="h-8 w-48" />
      </div>
    );
  }

  if (packQuery.isError || !packQuery.data) {
    if (
      packQuery.error instanceof ApiError &&
      packQuery.error.status === 404
    ) {
      return (
        <EmptyState
          title={tr("No se encontró el pack")}
          description={tr("Usá el nombre de carpeta, por ejemplo /packs/java/skills.")}
          actionLabel={tr("Ir al listado")}
          onAction={() => router.push("/packs")}
        />
      );
    }
    return (
      <ErrorState
        description={tr("No se pudo cargar el pack. Reintentar")}
        onRetry={() => packQuery.refetch()}
      />
    );
  }

  const pack = packQuery.data;
  return (
    <PackFileEditor
      packId={pack.id}
      packName={pack.name}
      kind="skill"
      fileId={skillId}
    />
  );
}
