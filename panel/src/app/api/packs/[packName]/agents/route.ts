import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { assertCan } from "@/lib/permissions";
import {
  agentFile,
  defaultAgentMarkdown,
  listAgents,
  pathExists,
  resolvePackName,
  syncPackFileToLibrary,
  writeTextFile,
} from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

type Ctx = { params: Promise<{ packName: string }> };

function errorResponse(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json({ message: err.message }, { status: err.status });
  }
  if (err instanceof z.ZodError) {
    return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
  }
  if (err instanceof Error && err.message.startsWith("Sin permiso")) {
    return NextResponse.json({ message: err.message }, { status: 403 });
  }
  console.error(err);
  return NextResponse.json(
    { message: tr("No se pudo completar la operación. Reintentar") },
    { status: 500 },
  );
}

export async function GET(req: Request, ctx: Ctx) {
  try {
    assertCan("pack:view");
    const { packName: raw } = await ctx.params;
    const packName = await resolvePackName(raw);
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
    const pagina = Math.max(1, Number(url.searchParams.get("pagina") ?? 1) || 1);
    const por_pagina = Math.min(
      100,
      Math.max(1, Number(url.searchParams.get("por_pagina") ?? 25) || 25),
    );
    let items = await listAgents(packName);
    if (q) {
      items = items.filter(
        (i) =>
          i.id.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q),
      );
    }
    const total = items.length;
    const start = (pagina - 1) * por_pagina;
    return NextResponse.json({
      items: items.slice(start, start + por_pagina),
      total,
      pagina,
      por_pagina,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

const createSchema = z.object({
  id: z
    .string()
    .min(1, tr("Ingresá un id"))
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, tr("Usá kebab-case: security-reviewer"))
    .refine((id) => !id.startsWith("team-"), "No puede empezar con team- (son los agentes que arma el equipo)"),
  description: z.string().optional().default(""),
  label: z.string().optional().default(""),
  content: z.string().optional(),
});

export async function POST(req: Request, ctx: Ctx) {
  try {
    assertCan("pack:edit");
    const { packName: raw } = await ctx.params;
    const packName = await resolvePackName(raw);
    const body = createSchema.parse(await req.json());
    const file = agentFile(packName, body.id);
    if (await pathExists(file)) {
      throw new ApiError(tr("Ya existe un agente con ese id"));
    }
    const content =
      body.content ?? defaultAgentMarkdown(body.id, body.description, body.label);
    await writeTextFile(file, content);
    const library = await syncPackFileToLibrary(packName, "agent", body.id, content);
    return NextResponse.json({ id: body.id, library }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
