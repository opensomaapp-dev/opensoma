import { NextResponse } from "next/server";
import { deleteTemplate, detectPlaceholders, listTemplates, saveTemplate } from "@opensoma/lib/templates.mjs";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { rebuildTeamAgents, templateAssignables } from "@/lib/fs/team-fs";
import { tr } from "@/i18n/text";

const fail = (err: unknown, status = 400) => NextResponse.json({ message: err instanceof Error ? err.message : String(err) }, { status });
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim()) : []);

/** GET → plantillas de la biblioteca + lo que se les puede asignar (skills y agentes base). */
export async function GET() {
  try {
    return NextResponse.json({ templates: listTemplates(getProjectRoot()), ...templateAssignables() });
  } catch (err) {
    return fail(err, 500);
  }
}

/** POST { id, name, type, step, description, placeholders, skills, agents, content } → crea o reemplaza y regenera los agentes. */
export async function POST(req: Request) {
  try {
    const b = (await req.json()) as Record<string, unknown>;
    const content = typeof b.content === "string" ? b.content : "";
    if (!content.trim()) return fail(new Error(tr("La plantilla no tiene contenido")));
    const placeholders = list(b.placeholders);
    const template = saveTemplate(getProjectRoot(), {
      id: typeof b.id === "string" ? b.id.trim() : "",
      name: typeof b.name === "string" ? b.name : "",
      type: typeof b.type === "string" ? b.type : "",
      step: typeof b.step === "string" ? b.step : "",
      description: typeof b.description === "string" ? b.description : "",
      // Si no se indicaron, los que aparecen en el contenido como {{NOMBRE}}
      placeholders: placeholders.length ? placeholders : detectPlaceholders(content),
      skills: list(b.skills),
      agents: list(b.agents),
      content,
    });
    // Los agentes del equipo tienen la lista de plantillas adentro: se regeneran
    return NextResponse.json({ template, rebuild: await rebuildTeamAgents() });
  } catch (err) {
    return fail(err);
  }
}

/** DELETE ?id= → borra la plantilla y regenera los agentes. */
export async function DELETE(req: Request) {
  try {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    deleteTemplate(getProjectRoot(), id);
    return NextResponse.json({ ok: true, rebuild: await rebuildTeamAgents() });
  } catch (err) {
    return fail(err);
  }
}
