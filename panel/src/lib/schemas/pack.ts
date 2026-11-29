import { z } from "zod";
import { tr } from "@/i18n/text";

/** Lo que el pack le asigna a un agente: sus skills, rules y plantillas (como agent-bindings.json) */
export const agentBindingSchema = z.object({
  skills: z.array(z.string().min(1)).default([]),
  rules: z.array(z.string().min(1)).default([]),
  templates: z.array(z.string().min(1)).optional(),
});

export const agentBindingsSchema = z.record(z.string(), agentBindingSchema);

export const packKindSchema = z.literal("training-pack");

/** Qué clases de cosas trae (skills, rules, templates, agents, teams…): informativo, lo que hay sale de sus carpetas. */
export const packContainsSchema = z.string();

/**
 * Pack portable en `.opensoma/packs/<nombre>/` (PACK.json + agent-bindings + su contenido en `.opensoma/`).
 * `id` = nombre de carpeta del pack.
 */
export const packSchema = z.object({
  id: z.string().min(1),
  name: z
    .string()
    .min(1, tr("Ingresá un nombre"))
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, tr("El nombre va en minúsculas, con guiones en vez de espacios (ej.: atencion-al-cliente)")),
  profile: z.string().min(1, tr("Ingresá un perfil")),
  owner: z.string().min(1, tr("Ingresá un owner")),
  kind: packKindSchema.default("training-pack"),
  requires: z.array(z.string()).default(["framework"]),
  contains: z.array(packContainsSchema).default(["skills", "rules"]),
  notContains: z.array(z.string()).default(["agents"]),
  skills: z.array(z.string().min(1)).default([]),
  rules: z.array(z.string().min(1)).default([]),
  note: z.string().optional().default(""),
  /** Para qué sirve el pack, en una o dos líneas. */
  description: z.string().optional().default(""),
  /** Especialidad (ia, backend, legal…): vacío = sirve para cualquiera. */
  area: z.string().optional().default(""),
  version: z.string().optional().default(""),
  bindings: agentBindingsSchema.default({}),
  /** Lo que trae además de skills y rules (solo se lee: sale de sus carpetas). */
  agents: z.array(z.string()).default([]),
  templates: z.array(z.string()).default([]),
  teams: z.array(z.string()).default([]),
  updated_at: z.string().datetime(),
});

export type Pack = z.infer<typeof packSchema>;

export const packCreateSchema = packSchema
  .omit({
    id: true,
    updated_at: true,
    agents: true,
    templates: true,
    teams: true,
  })
  .extend({
    profile: z.string().optional().default(""),
    owner: z.string().optional().default(""),
    skills: z.array(z.string().min(1)).default([]),
    rules: z.array(z.string().min(1)).default([]),
    /** Arrancar con todo lo de otro pack (sus agentes, skills, rules, plantillas y equipos). */
    from: z.string().optional(),
  });

export type PackCreateInput = z.infer<typeof packCreateSchema>;

export const packUpdateSchema = packCreateSchema
  .omit({ name: true })
  .partial()
  .extend({
    name: z
      .string()
      .min(1)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .optional(),
  });

export type PackUpdateInput = z.infer<typeof packUpdateSchema>;

export const packListQuerySchema = z.object({
  q: z.string().optional().default(""),
  orden: z
    .string()
    .regex(/^[a-z_]+:(asc|desc)$/)
    .optional()
    .default("updated_at:desc"),
  pagina: z.coerce.number().int().min(1).optional().default(1),
  por_pagina: z.coerce.number().int().min(1).max(100).optional().default(25),
});

export type PackListQuery = z.infer<typeof packListQuerySchema>;

export const packListResultSchema = z.object({
  items: z.array(packSchema),
  total: z.number().int().nonnegative(),
  pagina: z.number().int().min(1),
  por_pagina: z.number().int().min(1),
});

export type PackListResult = z.infer<typeof packListResultSchema>;

/** Bundle portable para exportar / importar (sin zip). */
export const packBundleSchema = z.object({
  format: z.literal("skillforge-pack"),
  version: z.literal(1),
  pack: z.object({
    name: z.string().min(1),
    profile: z.string().min(1),
    owner: z.string().min(1),
    kind: packKindSchema.default("training-pack"),
    requires: z.array(z.string()).default(["framework"]),
    contains: z.array(packContainsSchema).default(["skills", "rules"]),
    notContains: z.array(z.string()).default(["agents"]),
    skills: z.array(z.string()).default([]),
    rules: z.array(z.string()).default([]),
    note: z.string().optional().default(""),
  }),
  bindings: z.object({
    pack: z.string().optional(),
    description: z.string().optional(),
    bindings: agentBindingsSchema.default({}),
  }),
  skills: z.record(z.string(), z.string()).default({}),
  rules: z.record(z.string(), z.string()).default({}),
});

export type PackBundle = z.infer<typeof packBundleSchema>;
