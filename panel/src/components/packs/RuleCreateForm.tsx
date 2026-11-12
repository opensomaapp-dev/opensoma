"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { PackSubnav } from "@/components/packs/PackSubnav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createPackRule } from "@/lib/api/pack-files";
import { can } from "@/lib/permissions";
import { tr } from "@/i18n/text";

const schema = z.object({
  id: z
    .string()
    .min(1, tr("Ingresá un nombre"))
    .regex(
      /^[a-z0-9][a-z0-9._-]*(\.md)?$/i,
      tr("Usá un nombre válido: architecture.md"),
    ),
  description: z.string().min(1, tr("Ingresá una descripción corta")),
  content: z.string().optional(),
});

type FormValues = z.infer<typeof schema>;

export function RuleCreateForm({
  packId,
  packName,
}: {
  packId: string;
  packName: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const canEdit = can("pack:edit");

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    mode: "onBlur",
    defaultValues: { id: "", description: "", content: "" },
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty, isSubmitting },
  } = form;

  useEffect(() => {
    if (!isDirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const mutation = useMutation({
    mutationFn: (values: FormValues) =>
      createPackRule(packName, {
        id: values.id,
        description: values.description,
        content: values.content?.trim() || undefined,
      }),
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["pack-rules", packName] });
      toast.success(tr("Rule creada"));
      router.push(`/packs/${packId}/rules/${encodeURIComponent(data.id)}`);
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : tr("No se pudo crear la rule. Reintentar"),
      );
    },
  });

  function leave() {
    if (isDirty && !window.confirm(tr("Hay cambios sin guardar. Salir de todas formas?"))) {
      return;
    }
    router.push(`/packs/${packId}/rules`);
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PackSubnav packId={packId} packName={packName} />
      <div className="h-full min-h-0 overflow-y-auto">
        <form
          className="mx-auto flex w-full max-w-[640px] flex-col gap-6 p-4"
          onSubmit={handleSubmit((v) => mutation.mutateAsync(v))}
          noValidate
        >
          <div>
            <h1 className="text-[22px] font-semibold leading-7 text-ink">
              {tr("Crear rule")}
            </h1>
            <p className="mt-1 text-body text-ink-muted">
              {tr("Se crea .opensoma/rules/<nombre>.md")}
            </p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="id">{tr("Nombre de archivo")}</Label>
            <Input
              id="id"
              placeholder="architecture.md"
              className="font-mono"
              disabled={!canEdit}
              aria-invalid={!!errors.id}
              {...register("id")}
            />
            {errors.id ? (
              <p className="text-[12px] leading-4 text-danger">{errors.id.message}</p>
            ) : null}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="description">{tr("Descripción")}</Label>
            <Input
              id="description"
              placeholder={tr("Arquitectura y capas del módulo")}
              disabled={!canEdit}
              aria-invalid={!!errors.description}
              {...register("description")}
            />
            {errors.description ? (
              <p className="text-[12px] leading-4 text-danger">
                {errors.description.message}
              </p>
            ) : null}
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="content">{tr("Contenido (opcional)")}</Label>
            <Textarea
              id="content"
              placeholder={tr("Dejá vacío para usar la plantilla inicial")}
              className="min-h-48 font-mono text-ui"
              disabled={!canEdit}
              {...register("content")}
            />
          </div>

          <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-line bg-canvas px-4 py-3">
            <Button
              type="submit"
              variant="primary"
              disabled={!canEdit || isSubmitting || mutation.isPending}
              title={!canEdit ? tr("Sin permiso para editar") : undefined}
            >
              {tr("Crear rule")}
            </Button>
            <Button type="button" variant="ghost" onClick={leave}>
              {tr("Cancelar")}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
