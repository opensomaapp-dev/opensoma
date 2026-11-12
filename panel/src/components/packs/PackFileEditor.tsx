"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { EmptyState, ErrorState } from "@/components/feedback";
import { PackSubnav } from "@/components/packs/PackSubnav";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  getPackSkill,
  savePackSkill,
  getPackRule,
  savePackRule,
  deletePackSkill,
  deletePackRule,
  getPackAgent,
  savePackAgent,
  deletePackAgent,
} from "@/lib/api/pack-files";
import { can } from "@/lib/permissions";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { tr } from "@/i18n/text";

type PackFileEditorProps = {
  packId: string;
  packName: string;
  kind: "skill" | "rule" | "agent";
  fileId: string;
};

const KINDS = {
  skill: { list: "skills", key: "pack-skills", noun: tr("la skill"), saved: tr("Skill guardada"), deleted: tr("Skill eliminada"), del: tr("Eliminar skill"), get: getPackSkill, save: savePackSkill, remove: deletePackSkill },
  rule: { list: "rules", key: "pack-rules", noun: tr("la rule"), saved: tr("Rule guardada"), deleted: tr("Rule eliminada"), del: tr("Eliminar rule"), get: getPackRule, save: savePackRule, remove: deletePackRule },
  agent: { list: "agents", key: "pack-agents", noun: tr("el agente"), saved: tr("Agente guardado"), deleted: tr("Agente eliminado"), del: tr("Eliminar agente"), get: getPackAgent, save: savePackAgent, remove: deletePackAgent },
} as const;

export function PackFileEditor({
  packId,
  packName,
  kind,
  fileId,
}: PackFileEditorProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const canEdit = can("pack:edit");
  const k = KINDS[kind];
  const listHref = `/packs/${packId}/${k.list}`;
  const queryKey = ["pack-file", packName, kind, fileId] as const;
  const [confirmDelete, setConfirmDelete] = useState(false);

  const fileQuery = useQuery({
    queryKey,
    queryFn: () => k.get(packName, fileId),
  });

  const [draft, setDraft] = useState("");
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (fileQuery.data) {
      setDraft(fileQuery.data.content);
      setDirty(false);
    }
  }, [fileQuery.data]);

  useEffect(() => {
    if (!dirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const saveMutation = useMutation({
    mutationFn: (content: string) => k.save(packName, fileId, content),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey, data);
      setDraft(data.content);
      setDirty(false);
      toast.success(k.saved);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : tr("No se pudo guardar. Reintentar"),
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => k.remove(packName, fileId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [k.key, packName],
      });
      toast.success(k.deleted);
      router.push(listHref);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : tr("No se pudo eliminar. Reintentar"),
      );
    },
  });

  if (fileQuery.isLoading) {
    return (
      <div className="flex h-full flex-col">
        <PackSubnav packId={packId} packName={packName} />
        <div className="flex flex-col gap-3 p-4">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-full min-h-64 w-full" />
        </div>
      </div>
    );
  }

  if (fileQuery.isError) {
    return (
      <div className="flex h-full flex-col">
        <PackSubnav packId={packId} packName={packName} />
        <ErrorState
          description={
            fileQuery.error instanceof Error
              ? fileQuery.error.message
              : tr("No se pudo cargar el archivo. Reintentar")
          }
          onRetry={() => fileQuery.refetch()}
        />
      </div>
    );
  }

  if (!fileQuery.data) {
    return (
      <div className="flex h-full flex-col">
        <PackSubnav packId={packId} packName={packName} />
        <EmptyState
          title={tr("No se encontró {noun}", { noun: k.noun })}
          description={tr("Puede no existir en disco o el enlace es incorrecto.")}
          actionLabel={tr("Volver al listado")}
          onAction={() => router.push(listHref)}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-panel">
      <PackSubnav packId={packId} packName={packName} />
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-mono text-[18px] font-semibold leading-[26px] text-ink tabular-nums">
            {fileQuery.data.id}
          </h1>
          <p className="truncate font-mono text-meta tabular-nums text-ink-faint">
            {fileQuery.data.path}
          </p>
        </div>
        <Button
          type="button"
          variant="primary"
          disabled={!canEdit || !dirty || saveMutation.isPending}
          title={!canEdit ? tr("Sin permiso para editar") : undefined}
          onClick={() => saveMutation.mutate(draft)}
        >
          {tr("Guardar cambios")}
        </Button>
        {canEdit ? (
          <Button
            type="button"
            variant="danger"
            onClick={() => setConfirmDelete(true)}
          >
            {tr("Eliminar")}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            if (
              dirty &&
              !window.confirm(tr("Hay cambios sin guardar. Salir de todas formas?"))
            ) {
              return;
            }
            router.push(listHref);
          }}
        >
          {tr("Volver al listado")}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto flex h-full max-w-[960px] flex-col gap-1.5">
          <Label htmlFor="file-content">{tr("Contenido")}</Label>
          <Textarea
            id="file-content"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setDirty(e.target.value !== fileQuery.data?.content);
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                if (canEdit && dirty) saveMutation.mutate(draft);
              }
            }}
            disabled={!canEdit}
            title={!canEdit ? tr("Sin permiso para editar") : undefined}
            spellCheck={false}
            className="min-h-[calc(100vh-220px)] flex-1 resize-y font-mono text-ui leading-[18px]"
            aria-label={tr("Contenido de {noun}", { noun: k.noun })}
          />
        </div>
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent className="max-w-md border border-line bg-popover shadow-float sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-medium text-ink">
              {k.del}
            </DialogTitle>
            <DialogDescription className="text-ui text-ink-muted">
              {tr("Se borra del disco. Esta acción no se puede deshacer.")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 border-line bg-popover sm:justify-start">
            <Button
              variant="danger"
              type="button"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
            >
              {k.del}
            </Button>
            <Button
              variant="ghost"
              type="button"
              onClick={() => setConfirmDelete(false)}
            >
              {tr("Cancelar")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
