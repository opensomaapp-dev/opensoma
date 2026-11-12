import { z } from "zod";
import { tr } from "@/i18n/text";

/** Valores del formulario (bindings con arrays seleccionables). */
export const packFormSchema = z
  .object({
    name: z
      .string()
      .min(1, tr("Ingresá un nombre"))
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, tr("Usá kebab-case: java, node-api")),
    profile: z.string().min(1, tr("Ingresá un perfil")),
    note: z.string(),
    bindings: z.array(
      z.object({
        agent: z.string().min(1, tr("Elegí un agente")),
        skills: z.array(z.string().min(1)).min(1, tr("Agregá al menos una skill")),
        rules: z.array(z.string().min(1)),
      }),
    ),
  })
  .superRefine((values, ctx) => {
    values.bindings.forEach((row, index) => {
      if (row.skills.length === 0) {
        ctx.addIssue({
          code: "custom",
          message: tr("Agregá al menos una skill"),
          path: ["bindings", index, "skills"],
        });
      }
    });
  });

export type PackFormValues = z.infer<typeof packFormSchema>;

/** Agentes core de opensoma que suelen mapearse en un training pack. */
export const PACK_AGENT_OPTIONS = [
  "planner",
  "feature-executor",
  "test-generator",
  "code-reviewer",
  "devops-engineer",
  "documenter",
] as const;
