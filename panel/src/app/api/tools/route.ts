import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { saveProjectMcp, testTool, toolsState } from "@/lib/fs/tools-fs";
import type { McpYaml } from "@/types/team";
import { tr } from "@/i18n/text";

/** La primera vez npx descarga el servidor: puede tardar. */
export const maxDuration = 180;

function errorResponse(err: unknown) {
  if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
  if (err instanceof z.ZodError) return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  console.error(err);
  return NextResponse.json({ message: tr("No se pudo completar la operación. Reintentar") }, { status: 500 });
}

/** Catálogo + estado de las conexiones con login. */
export async function GET() {
  try {
    return NextResponse.json(toolsState());
  } catch (err) {
    return errorResponse(err);
  }
}

/** PUT { mcp } → guarda las conexiones del proyecto (sin claves: solo referencias ${NOMBRE}). */
export async function PUT(req: Request) {
  try {
    const { mcp } = z.object({ mcp: z.record(z.string(), z.record(z.string(), z.unknown())) }).parse(await req.json());
    return NextResponse.json({ connections: saveProjectMcp(mcp as Record<string, McpYaml>) });
  } catch (err) {
    return errorResponse(err);
  }
}

/** POST { name } → prueba la conexión con esa herramienta (arranca el servidor MCP y lista sus funciones). */
export async function POST(req: Request) {
  try {
    const { name } = z.object({ name: z.string().regex(/^[a-z][a-z0-9_-]*$/) }).parse(await req.json());
    return NextResponse.json(await testTool(name));
  } catch (err) {
    return errorResponse(err);
  }
}
