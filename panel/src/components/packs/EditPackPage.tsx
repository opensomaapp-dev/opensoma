"use client";

import { useQuery } from "@tanstack/react-query";
import { PackForm } from "@/components/packs/PackForm";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Skeleton } from "@/components/ui/skeleton";
import { getPack } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { can } from "@/lib/permissions";
import { useRouter } from "next/navigation";
import { tr } from "@/i18n/text";

export function EditarPackPage({ packId }: { packId: string }) {
  const router = useRouter();
  const canEdit = can("pack:edit");

  const detailQuery = useQuery({
    queryKey: ["pack", packId],
    queryFn: () => getPack(packId),
  });

  if (!canEdit) {
    return (
      <ErrorState
        title={tr("Sin permiso")}
        description={tr("No tenés permiso para editar packs.")}
      />
    );
  }

  if (detailQuery.isLoading) {
    return (
      <div className="flex h-full flex-col gap-4 bg-canvas p-4">
        <Skeleton className="h-12 w-full bg-surface-sunk" />
        <div className="flex min-h-0 flex-1 gap-4">
          <Skeleton className="hidden h-full w-48 shrink-0 bg-surface-sunk lg:block" />
          <Skeleton className="h-64 flex-1 bg-surface-sunk" />
        </div>
      </div>
    );
  }

  if (detailQuery.isError) {
    const notFound =
      detailQuery.error instanceof ApiError && detailQuery.error.status === 404;
    if (notFound) {
      return (
        <EmptyState
          title={tr("No se encontró el pack")}
          description={tr("Puede haber sido eliminado o el enlace es incorrecto.")}
          actionLabel={tr("Ir al listado")}
          onAction={() => router.push("/packs")}
        />
      );
    }
    return (
      <ErrorState
        description={tr("No se pudo cargar el pack. Reintentar")}
        onRetry={() => detailQuery.refetch()}
      />
    );
  }

  return <PackForm mode="edit" pack={detailQuery.data} />;
}
