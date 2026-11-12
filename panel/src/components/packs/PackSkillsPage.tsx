"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { SkillsList } from "@/components/packs/SkillsList";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Skeleton } from "@/components/ui/skeleton";
import { getPack } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { tr } from "@/i18n/text";

export function PackSkillsPage({ packId }: { packId: string }) {
  const router = useRouter();
  const packQuery = useQuery({
    queryKey: ["pack", packId],
    queryFn: () => getPack(packId),
  });

  if (packQuery.isLoading) {
    return (
      <div className="p-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="mt-4 h-64 w-full" />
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
  return <SkillsList packId={pack.id} packName={pack.name} />;
}
