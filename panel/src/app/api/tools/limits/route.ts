import { NextResponse } from "next/server";
import { clearExhausted, exhaustedTools } from "@opensoma/run/limits.mjs";
import { planUsage } from "@opensoma/run/usage.mjs";
import { TOOLS as ENGINE_TOOLS } from "@opensoma/team/spec.mjs";
import { installedToolsAsync } from "@/lib/fs/tools-overview";
import { tr } from "@/i18n/text";

// Las que pueden quedarse sin plan (todas menos Ollama, que es local)
const TOOLS: string[] = (ENGINE_TOOLS as string[]).filter((t) => t !== "ollama");

/**
 * GET → herramientas sin uso ahora (plan agotado) y hasta cuándo, el uso de cada plan y las instaladas en esta PC
 * (el panel muestra el uso de todas las instaladas, y una que se desinstala deja de aparecer).
 */
export async function GET() {
  // Buscar las instaladas corre where.exe por cada herramienta: aparte y recordado
  const found = await installedToolsAsync();
  const installed = TOOLS.filter((t) => found[t]);
  return NextResponse.json({ exhausted: exhaustedTools(), usage: planUsage(), installed });
}

/** DELETE ?tool=claude-code → el usuario avisa que ya tiene uso de nuevo. */
export async function DELETE(req: Request) {
  const tool = new URL(req.url).searchParams.get("tool") ?? "";
  if (!TOOLS.includes(tool)) return NextResponse.json({ message: tr("Herramienta inválida") }, { status: 400 });
  clearExhausted(tool);
  return NextResponse.json({ exhausted: exhaustedTools(), usage: planUsage() });
}
