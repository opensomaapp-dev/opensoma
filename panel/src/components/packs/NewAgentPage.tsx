"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { AgentCreateForm } from "@/components/packs/AgentCreateForm";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Skeleton } from "@/components/ui/skeleton";
import { getPack } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { tr } from "@/i18n/text";

export function NuevoAgentePage({ packId }: { packId: string }) {
  const router = useRouter();
  const packQuery = useQuery({
    queryKey: ["pack", packId],
    queryFn: () => getPack(packId),
  });

  if (packQuery.isLoading) {
    return (
      <div className="p-4">
        <Skeleton className="h-40 w-full max-w-[640px]" />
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
  return <AgentCreateForm packId={pack.id} packName={pack.name} />;
}
