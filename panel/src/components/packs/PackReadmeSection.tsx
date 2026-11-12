"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Markdown } from "@/components/board/Markdown";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { getPackReadme, savePackReadme } from "@/lib/api/pack-files";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

type PackReadmeSectionProps = {
  packName: string;
};

/**
 * Editor inline de README.md del pack portable.
 * Guardar + toast con Deshacer.
 */
export function PackReadmeSection({ packName }: PackReadmeSectionProps) {
  const queryClient = useQueryClient();
  const canEdit = can("pack:edit");
  const queryKey = ["pack-readme", packName] as const;

  const readmeQuery = useQuery({
    queryKey,
    queryFn: () => getPackReadme(packName),
  });

  const [draft, setDraft] = useState("");
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (readmeQuery.data) {
      setDraft(readmeQuery.data.content);
      setDirty(false);
    }
  }, [readmeQuery.data]);

  const saveMutation = useMutation({
    mutationFn: async (content: string) => {
      const previous =
        queryClient.getQueryData<{ content: string }>(queryKey)?.content ?? "";
      const data = await savePackReadme(packName, content);
      return { data, previous };
    },
    onSuccess: ({ data, previous }) => {
      queryClient.setQueryData(queryKey, data);
      setDraft(data.content);
      setDirty(false);
      setEditing(false);
      toast.success(tr("README guardado"), {
        action: {
          label: tr("Deshacer"),
          onClick: () => {
            void savePackReadme(packName, previous).then((restored) => {
              queryClient.setQueryData(queryKey, restored);
              setDraft(restored.content);
              setDirty(false);
              toast.success(tr("Cambios deshechos"));
            });
          },
        },
        duration: 5000,
      });
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : tr("No se pudo guardar. Reintentar"),
      );
    },
  });

  const content = readmeQuery.data?.content ?? "";
  const long = content.split("\n").length > 30;

  return (
    <section className="overflow-hidden rounded-lg border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <div>
          <h3 className="text-[15px] font-semibold leading-[22px] text-ink">README</h3>
          <p className="text-meta text-ink-faint">{tr("Cómo se usa el pack")}</p>
        </div>
        {canEdit && readmeQuery.isSuccess ? (
          editing ? (
            <div className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (dirty && !window.confirm(tr("Hay cambios sin guardar. Descartarlos?"))) return;
                  setDraft(content);
                  setDirty(false);
                  setEditing(false);
                }}
              >
                {tr("Cancelar")}
              </Button>
              <Button type="button" variant="primary" size="sm" disabled={!dirty || saveMutation.isPending} onClick={() => saveMutation.mutate(draft)}>
                {tr("Guardar")}
              </Button>
            </div>
          ) : (
            <Button type="button" variant="secondary" size="sm" onClick={() => setEditing(true)}>
              {tr("Editar")}
            </Button>
          )
        ) : null}
      </div>

      {readmeQuery.isLoading ? (
        <div className="p-4">
          <Skeleton className="h-32 w-full bg-surface-sunk" />
        </div>
      ) : null}

      {readmeQuery.isError ? (
        <div className="flex flex-wrap items-center gap-2 px-4 py-8">
          <p className="text-ui text-ink-muted">{tr("No se pudo cargar el README.")}</p>
          <Button type="button" variant="secondary" size="sm" onClick={() => readmeQuery.refetch()}>
            {tr("Reintentar")}
          </Button>
        </div>
      ) : null}

      {readmeQuery.isSuccess && editing ? (
        <div className="p-4">
          <Textarea
            id={`pack-readme-${packName}`}
            value={draft}
            autoFocus
            onChange={(e) => {
              setDraft(e.target.value);
              setDirty(e.target.value !== content);
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                if (canEdit && dirty) saveMutation.mutate(draft);
              }
            }}
            spellCheck={false}
            placeholder="# Training pack: nombre"
            className="min-h-96 resize-y font-mono text-ui leading-[18px]"
            aria-label={tr("Contenido del README")}
          />
          <p className="mt-1 text-[11px] text-ink-faint">{tr("Markdown · Ctrl+Enter guarda")}</p>
        </div>
      ) : null}

      {readmeQuery.isSuccess && !editing ? (
        !content.trim() ? (
          <p className="px-4 py-6 text-ui text-ink-muted">{tr("Todavía no tiene README.")}</p>
        ) : (
          <div className="relative">
            <div className={cn("px-5 py-4 text-ui leading-6 text-ink-muted", long && !expanded && "max-h-[420px] overflow-hidden")}>
              <Markdown text={content} />
            </div>
            {long ? (
              <div className={cn("flex justify-center px-4 pb-3", !expanded && "absolute inset-x-0 bottom-0 bg-gradient-to-t from-panel via-panel/90 to-transparent pt-16")}>
                <Button type="button" variant="secondary" size="sm" onClick={() => setExpanded((v) => !v)}>
                  {expanded ? tr("Ver menos") : tr("Ver todo")}
                </Button>
              </div>
            ) : null}
          </div>
        )
      ) : null}
    </section>
  );
}
