import { NextResponse } from "next/server";
import { listModels } from "@opensoma/lib/tool-models.mjs";
import { TOOLS } from "@opensoma/team/spec.mjs";
import { tr } from "@/i18n/text";

/** GET ?tool=opencode&refresh=1&ollama=<url> → modelos que ofrece esa herramienta instalada (se le pregunta a ella). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const tool = url.searchParams.get("tool");
  // Solo las del motor (verificadas, Ollama y las experimentales del catálogo)
  if (!tool || !(TOOLS as string[]).includes(tool)) {
    return NextResponse.json({ message: tr("Herramienta desconocida") }, { status: 400 });
  }
  try {
    const ollamaUrl = url.searchParams.get("ollama");
    return NextResponse.json(await listModels(tool, { refresh: url.searchParams.get("refresh") === "1", ollamaUrl }));
  } catch (err) {
    console.error(err);
    return NextResponse.json({ message: tr("No se pudieron leer los modelos de la herramienta") }, { status: 500 });
  }
}
