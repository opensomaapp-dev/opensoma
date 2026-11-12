"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRight,
  FileText,
  Plus,
  Puzzle,
  Trash2,
} from "lucide-react";

import { ChipMultiSelect } from "@/components/packs/ChipMultiSelect";
import { PackSubnav } from "@/components/packs/PackSubnav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  createPack,
  updatePack,
  type Pack,
  type PackCreateInput,
} from "@/lib/api";
import { listPackRules, listPackSkills } from "@/lib/api/pack-files";
import {
  PACK_AGENT_OPTIONS,
  packFormSchema,
  type PackFormValues,
} from "@/lib/schemas/pack-form";
import { can } from "@/lib/permissions";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { tr, intlLocale } from "@/i18n/text";

type PackFormProps = {
  mode: "create" | "edit";
  pack?: Pack;
};

function toFormValues(pack?: Pack): PackFormValues {
  if (!pack) {
    return {
      name: "",
      profile: "",
      note: "",
      bindings: [],
    };
  }
  return {
    name: pack.name,
    profile: pack.profile,
    note: pack.note ?? "",
    bindings: Object.entries(pack.bindings).map(([agent, b]) => ({
      agent,
      skills: [...b.skills],
      rules: [...b.rules],
    })),
  };
}

function toCreateInput(
  values: PackFormValues,
  catalog: { skills: string[]; rules: string[] },
  existingOwner?: string,
): PackCreateInput {
  const bindings: PackCreateInput["bindings"] = {};
  for (const row of values.bindings) {
    bindings[row.agent.trim()] = {
      skills: row.skills,
      rules: row.rules,
    };
  }
  return {
    name: values.name,
    profile: values.profile,
    owner: existingOwner || "workspace",
    note: values.note,
    kind: "training-pack",
    requires: ["framework"],
    contains: ["skills", "rules"],
    notContains: ["agents"],
    skills: catalog.skills,
    rules: catalog.rules,
    bindings,
  };
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="text-[12px] leading-4 text-danger" role="alert">
      {message}
    </p>
  );
}

function FieldRow({
  label,
  hint,
  htmlFor,
  children,
  error,
}: {
  label: string;
  hint?: string;
  htmlFor: string;
  children: React.ReactNode;
  error?: string;
}) {
  return (
    <div className="grid items-start gap-2 border-b border-line py-3 last:border-b-0 md:grid-cols-[200px_minmax(0,1fr)] md:gap-6">
      <div className="min-w-0 md:pt-2">
        <Label htmlFor={htmlFor}>{label}</Label>
        {hint ? <p className="mt-1 text-meta text-ink-faint">{hint}</p> : null}
      </div>
      <div className="min-w-0">
        {children}
        <FieldError message={error} />
      </div>
    </div>
  );
}

export function PackForm({ mode, pack }: PackFormProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [section, setSection] = useState("identidad");
  const canSubmit =
    mode === "create" ? can("pack:create") : can("pack:edit");
  const lockedReason =
    mode === "create"
      ? tr("Sin permiso para crear packs")
      : tr("Sin permiso para editar packs");

  const packName = pack?.name;

  const skillsQuery = useQuery({
    queryKey: ["pack-skills", packName, "form"],
    queryFn: () =>
      listPackSkills(packName!, { por_pagina: 100, pagina: 1 }),
    enabled: Boolean(packName),
  });

  const rulesQuery = useQuery({
    queryKey: ["pack-rules", packName, "form"],
    queryFn: () =>
      listPackRules(packName!, { por_pagina: 100, pagina: 1 }),
    enabled: Boolean(packName),
  });

  const skillOptions = useMemo(() => {
    const fromDisk = skillsQuery.data?.items.map((i) => i.id) ?? [];
    const fromPack = pack?.skills ?? [];
    return [...new Set([...fromDisk, ...fromPack])].sort((a, b) =>
      a.localeCompare(b, "es"),
    );
  }, [skillsQuery.data, pack?.skills]);

  const ruleOptions = useMemo(() => {
    const fromDisk = rulesQuery.data?.items.map((i) => i.id) ?? [];
    const fromPack = pack?.rules ?? [];
    return [...new Set([...fromDisk, ...fromPack])].sort((a, b) =>
      a.localeCompare(b, "es"),
    );
  }, [rulesQuery.data, pack?.rules]);

  const form = useForm<PackFormValues>({
    resolver: zodResolver(packFormSchema),
    mode: "onBlur",
    defaultValues: toFormValues(pack),
  });

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isDirty, isSubmitting },
    reset,
    watch,
  } = form;

  const bindingsArray = useFieldArray({ control, name: "bindings" });
  const bindingRows = watch("bindings") ?? [];
  const usedAgents = bindingRows.map((b) => b.agent);

  useEffect(() => {
    if (pack) reset(toFormValues(pack));
  }, [pack, reset]);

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
    mutationFn: async (values: PackFormValues) => {
      const input = toCreateInput(
        values,
        {
          skills: skillOptions.length ? skillOptions : (pack?.skills ?? []),
          rules: ruleOptions.length ? ruleOptions : (pack?.rules ?? []),
        },
        pack?.owner,
      );
      if (mode === "create") return createPack(input);
      return updatePack(pack!.id, input);
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ["packs"] });
      queryClient.setQueryData(["pack", saved.id], saved);
      toast.success(mode === "create" ? tr("Pack creado") : tr("Pack actualizado"));
      reset(toFormValues(saved));
      router.push(`/packs/${saved.id}`);
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError
          ? err.message
          : tr("No se pudo guardar el pack. Reintentar"),
      );
    },
  });

  function requestLeave(href: string) {
    if (
      isDirty &&
      !window.confirm(tr("Hay cambios sin guardar. Salir de todas formas?"))
    ) {
      return;
    }
    router.push(href);
  }

  function goToSection(id: string) {
    setSection(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const agentChoices = PACK_AGENT_OPTIONS.filter(
    (a) => !usedAgents.includes(a),
  );

  const navItems = [
    { id: "identidad", label: tr("Identidad") },
    ...(mode === "create" ? [{ id: "archivos", label: tr("Archivos") }] : []),
    ...(mode === "edit" ? [{ id: "contenido", label: tr("Contenido") }] : []),
    { id: "bindings", label: tr("Bindings") },
  ];

  const actions = (
    <>
      <Button
        type="submit"
        variant="primary"
        disabled={!canSubmit || isSubmitting || mutation.isPending}
        title={!canSubmit ? lockedReason : undefined}
      >
        {mode === "create" ? tr("Crear pack") : tr("Guardar cambios")}
      </Button>
      <Button
        type="button"
        variant="ghost"
        onClick={() =>
          requestLeave(mode === "edit" && pack ? `/packs/${pack.id}` : "/packs")
        }
      >
        {tr("Cancelar")}
      </Button>
    </>
  );

  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas">
      {mode === "edit" && pack ? (
        <PackSubnav packId={pack.id} packName={pack.name} />
      ) : null}

      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={handleSubmit((values) => mutation.mutateAsync(values))}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            void handleSubmit((values) => mutation.mutateAsync(values))();
          }
        }}
        noValidate
      >
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-surface-sunk px-4">
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-semibold leading-7 text-ink">
              {mode === "create" ? tr("Crear pack") : tr("Editar pack")}
            </h1>
            <p className="truncate text-meta text-ink-muted">
              {mode === "create"
                ? tr("Se crea packs/<nombre>/ con PACK.json, bindings, schema y README.")
                : tr("Pack portable · identidad y bindings")}
            </p>
          </div>
          <div className="hidden shrink-0 items-center gap-2 sm:flex">
            {actions}
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          <nav
            className="hidden w-44 shrink-0 flex-col gap-1 border-r border-line bg-panel p-3 lg:flex"
            aria-label={tr("Secciones del formulario")}
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => goToSection(item.id)}
                className={cn(
                  "h-8 rounded px-2 text-left text-ui transition-opacity duration-100",
                  section === item.id
                    ? "bg-accent-tint font-medium text-accent-text"
                    : "text-ink-muted hover:bg-surface-hover hover:text-ink",
                )}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 p-4 pb-24">
              <nav
                className="flex gap-1 overflow-x-auto lg:hidden"
                aria-label={tr("Secciones")}
              >
                {navItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => goToSection(item.id)}
                    className={cn(
                      "h-8 shrink-0 rounded px-3 text-ui",
                      section === item.id
                        ? "bg-accent-tint font-medium text-accent-text"
                        : "border border-line bg-surface text-ink-muted",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </nav>

              <section
                id="identidad"
                className="scroll-mt-4 overflow-hidden rounded-lg border border-line bg-panel"
              >
                <div className="flex h-12 items-center border-b border-line bg-surface-sunk px-4">
                  <div>
                    <h2 className="text-[15px] font-medium leading-[22px] text-ink">
                      {tr("Identidad")}
                    </h2>
                    <p className="text-meta text-ink-faint">
                      {tr("Datos de PACK.json en packs/")}
                      {mode === "create" ? " " + tr("(se crea al guardar)") : ""}
                    </p>
                  </div>
                </div>
                <div className="px-4">
                  <FieldRow
                    label={tr("Nombre")}
                    hint={
                      mode === "create"
                        ? tr("kebab-case. Carpeta packs/<nombre>/")
                        : tr("Directorio del pack. No se renombra.")
                    }
                    htmlFor="name"
                    error={errors.name?.message}
                  >
                    <Input
                      id="name"
                      placeholder={tr("java")}
                      className="w-full max-w-sm font-mono tabular-nums"
                      disabled={!canSubmit || mode === "edit"}
                      title={
                        mode === "edit"
                          ? tr("El nombre es el directorio packs/<nombre>")
                          : !canSubmit
                            ? lockedReason
                            : undefined
                      }
                      aria-invalid={!!errors.name}
                      {...register("name")}
                    />
                  </FieldRow>

                  <FieldRow
                    label={tr("Perfil")}
                    hint={tr("Training profile.")}
                    htmlFor="profile"
                    error={errors.profile?.message}
                  >
                    <Input
                      id="profile"
                      placeholder="training-java"
                      className="w-full max-w-sm"
                      disabled={!canSubmit}
                      title={!canSubmit ? lockedReason : undefined}
                      aria-invalid={!!errors.profile}
                      {...register("profile")}
                    />
                  </FieldRow>

                  <FieldRow
                    label={tr("Nota")}
                    hint={tr("Para quien importe el pack.")}
                    htmlFor="note"
                  >
                    <Textarea
                      id="note"
                      placeholder="Training only (skills/rules + agent-bindings)."
                      className="min-h-20 w-full"
                      disabled={!canSubmit}
                      title={!canSubmit ? lockedReason : undefined}
                      {...register("note")}
                    />
                  </FieldRow>
                </div>
              </section>

              {mode === "create" ? (
                <section
                  id="archivos"
                  className="scroll-mt-4 overflow-hidden rounded-lg border border-line bg-panel"
                >
                  <div className="border-b border-line bg-surface-sunk px-4 py-3">
                    <h2 className="text-[15px] font-medium leading-[22px] text-ink">
                      {tr("Archivos del pack")}
                    </h2>
                    <p className="text-meta text-ink-faint">
                      {tr("Al crear se generan estos archivos. Después agregás skills, rules y bindings.")}
                    </p>
                  </div>
                  <ul className="divide-y divide-line font-mono text-ui text-ink">
                    <li className="px-4 py-3">
                      <span className="text-ink-muted">packs/</span>
                      {watch("name") || "<nombre>"}
                      <span className="text-ink-muted">/</span>
                      <span className="font-medium">PACK.json</span>
                      <span className="ml-2 font-sans text-meta text-ink-faint">
                        {tr("identidad")}
                      </span>
                    </li>
                    <li className="px-4 py-3">
                      <span className="text-ink-muted">…/</span>
                      <span className="font-medium">agent-bindings.json</span>
                      <span className="ml-2 font-sans text-meta text-ink-faint">
                        {tr("mapeo agentes → skills/rules")}
                      </span>
                    </li>
                    <li className="px-4 py-3">
                      <span className="text-ink-muted">…/</span>
                      <span className="font-medium">
                        agent-bindings.schema.json
                      </span>
                      <span className="ml-2 font-sans text-meta text-ink-faint">
                        {tr("validación del JSON")}
                      </span>
                    </li>
                    <li className="px-4 py-3">
                      <span className="text-ink-muted">…/</span>
                      <span className="font-medium">README.md</span>
                      <span className="ml-2 font-sans text-meta text-ink-faint">
                        {tr("cómo usar el pack")}
                      </span>
                    </li>
                    <li className="px-4 py-3">
                      <span className="text-ink-muted">…/</span>
                      <span className="font-medium">.opensoma/skills/</span>
                      <span className="ml-2 font-sans text-meta text-ink-faint">
                        {tr("vacío al inicio")}
                      </span>
                    </li>
                    <li className="px-4 py-3">
                      <span className="text-ink-muted">…/</span>
                      <span className="font-medium">.opensoma/rules/</span>
                      <span className="ml-2 font-sans text-meta text-ink-faint">
                        {tr("vacío al inicio")}
                      </span>
                    </li>
                  </ul>
                </section>
              ) : null}

              {mode === "edit" && pack ? (
                <section
                  id="contenido"
                  className="scroll-mt-4 overflow-hidden rounded-lg border border-line bg-panel"
                >
                  <div className="flex h-12 items-center border-b border-line bg-surface-sunk px-4">
                    <div>
                      <h2 className="text-[15px] font-medium leading-[22px] text-ink">
                        {tr("Contenido")}
                      </h2>
                      <p className="text-meta text-ink-faint">
                        {tr("Skills y rules en disco")}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
                    <Link
                      href={`/packs/${pack.id}/skills`}
                      className="group flex h-14 items-center justify-between gap-3 rounded border border-line bg-surface-sunk px-3 transition-[opacity,transform] duration-100 hover:border-line-strong hover:bg-surface-hover"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded bg-surface text-ink-muted">
                          <Puzzle size={16} aria-hidden />
                        </span>
                        <div className="min-w-0">
                          <p className="text-ui font-medium text-ink">{tr("Skills")}</p>
                          <p className="font-mono text-meta tabular-nums text-ink-muted">
                            {skillOptions.length.toLocaleString(intlLocale())} {tr("en disco")}
                          </p>
                        </div>
                      </div>
                      <ArrowRight
                        size={16}
                        className="shrink-0 text-ink-faint group-hover:text-ink"
                      />
                    </Link>
                    <Link
                      href={`/packs/${pack.id}/rules`}
                      className="group flex h-14 items-center justify-between gap-3 rounded border border-line bg-surface-sunk px-3 transition-[opacity,transform] duration-100 hover:border-line-strong hover:bg-surface-hover"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded bg-surface text-ink-muted">
                          <FileText size={16} aria-hidden />
                        </span>
                        <div className="min-w-0">
                          <p className="text-ui font-medium text-ink">{tr("Rules")}</p>
                          <p className="font-mono text-meta tabular-nums text-ink-muted">
                            {ruleOptions.length.toLocaleString(intlLocale())} {tr("en disco")}
                          </p>
                        </div>
                      </div>
                      <ArrowRight
                        size={16}
                        className="shrink-0 text-ink-faint group-hover:text-ink"
                      />
                    </Link>
                  </div>
                </section>
              ) : null}

              <section
                id="bindings"
                className="scroll-mt-4 overflow-hidden rounded-lg border border-line bg-panel"
              >
                <div className="flex h-12 items-center justify-between gap-3 border-b border-line bg-surface-sunk px-4">
                  <div className="min-w-0">
                    <h2 className="text-[15px] font-medium leading-[22px] text-ink">
                      {tr("Bindings")}
                    </h2>
                    <p className="truncate text-meta text-ink-faint">
                      {tr("Agente → skills y rules")}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="shrink-0"
                    disabled={!canSubmit || agentChoices.length === 0}
                    title={
                      !canSubmit
                        ? lockedReason
                        : agentChoices.length === 0
                          ? tr("Ya están todos los agentes")
                          : undefined
                    }
                    onClick={() => {
                      bindingsArray.append({
                        agent: agentChoices[0] ?? "",
                        skills: [],
                        rules: [],
                      });
                      goToSection("bindings");
                    }}
                  >
                    <Plus size={14} />
                    {tr("Agregar binding")}
                  </Button>
                </div>

                <div className="flex flex-col gap-3 p-4">
                  {mode === "edit" &&
                  skillOptions.length === 0 &&
                  !skillsQuery.isLoading ? (
                    <p className="rounded border border-line bg-warn-tint px-3 py-2 text-ui text-warn">
                      {tr("Todavía no hay skills en disco. Creá skills antes de armar bindings.")}
                    </p>
                  ) : null}

                  {bindingsArray.fields.length === 0 ? (
                    <div className="rounded border border-dashed border-line-strong bg-surface-sunk px-4 py-6 text-center">
                      <p className="text-ui text-ink-muted">
                        {tr("Todavía no hay bindings.")}
                      </p>
                      <p className="mt-1 text-meta text-ink-faint">
                        {tr("Agregá el planner u otro agente del framework.")}
                      </p>
                    </div>
                  ) : null}

                  {bindingsArray.fields.map((field, index) => {
                    const currentAgent = watch(`bindings.${index}.agent`);
                    const agentOptions = PACK_AGENT_OPTIONS.filter(
                      (a) => a === currentAgent || !usedAgents.includes(a),
                    );

                    return (
                      <div
                        key={field.id}
                        className="rounded border border-line bg-surface-sunk p-3"
                      >
                        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(160px,220px)_minmax(0,1fr)_minmax(0,1fr)_32px] lg:items-start">
                          <div className="flex min-w-0 flex-col gap-2">
                            <Label
                              htmlFor={`bindings.${index}.agent`}
                              className="h-4 leading-4"
                            >
                              {tr("Agente")}
                            </Label>
                            <select
                              id={`bindings.${index}.agent`}
                              className="h-control w-full rounded border border-line-strong bg-surface px-2 font-mono text-ui tabular-nums text-ink disabled:opacity-50"
                              disabled={!canSubmit}
                              aria-invalid={
                                !!errors.bindings?.[index]?.agent
                              }
                              {...register(`bindings.${index}.agent`)}
                            >
                              <option value="">{tr("Elegí un agente")}</option>
                              {agentOptions.map((a) => (
                                <option key={a} value={a}>
                                  {a}
                                </option>
                              ))}
                            </select>
                            <FieldError
                              message={
                                errors.bindings?.[index]?.agent?.message
                              }
                            />
                          </div>

                          <Controller
                            control={control}
                            name={`bindings.${index}.skills`}
                            render={({ field: f }) => (
                              <ChipMultiSelect
                                id={`bindings.${index}.skills`}
                                label={tr("Skills")}
                                options={skillOptions}
                                value={f.value}
                                onChange={f.onChange}
                                disabled={
                                  !canSubmit || skillOptions.length === 0
                                }
                                placeholder={tr("Agregar skill…")}
                                emptyHint={tr("Ninguna skill")}
                                depletedHint={tr("No hay más skills")}
                                error={
                                  errors.bindings?.[index]?.skills?.message
                                }
                              />
                            )}
                          />

                          <Controller
                            control={control}
                            name={`bindings.${index}.rules`}
                            render={({ field: f }) => (
                              <ChipMultiSelect
                                id={`bindings.${index}.rules`}
                                label={tr("Rules")}
                                options={ruleOptions}
                                value={f.value}
                                onChange={f.onChange}
                                disabled={
                                  !canSubmit || ruleOptions.length === 0
                                }
                                placeholder={tr("Agregar rule…")}
                                emptyHint={tr("Ninguna rule")}
                                depletedHint={tr("No hay más rules")}
                              />
                            )}
                          />

                          <div className="flex justify-end lg:pt-6">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="size-8"
                              disabled={!canSubmit}
                              aria-label={tr("Quitar binding")}
                              onClick={() => bindingsArray.remove(index)}
                            >
                              <Trash2 size={16} />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line bg-panel px-4 py-3 sm:hidden">
          {actions}
        </div>
      </form>
    </div>
  );
}
