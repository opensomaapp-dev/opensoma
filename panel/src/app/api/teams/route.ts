import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { addPackTeam, chooseDefaultTeam, createTeam, installedTeamManual, installedTeams, uninstallTeam } from "@/lib/fs/teams-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

/** GET → equipos instalados en el proyecto (el por defecto primero). GET ?manual=<equipo> → su manual de uso. */
export async function GET(req: Request) {
  try {
    const manual = new URL(req.url).searchParams.get("manual");
    if (manual !== null) {
      if (!/^[a-z0-9][a-z0-9-]*$/.test(manual)) return NextResponse.json({ message: tr("Equipo inválido") }, { status: 400 });
      return NextResponse.json({ content: installedTeamManual(manual) });
    }
    return NextResponse.json(installedTeams());
  } catch (err) {
    return errorResponse(err);
  }
}

const schema = z.object({ action: z.enum(["default", "remove", "install"]), name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, tr("Equipo inválido")) });

const createSchema = z.object({
  action: z.literal("create"),
  name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, tr("Equipo inválido")),
  description: z.string().optional().default(""),
  from: z.string().regex(/^[a-z0-9][a-z0-9-]*$/).optional(),
});

/** POST { action: default | remove | install, name } → elegir el por defecto, quitar uno o sumar uno de un pack. */
export async function POST(req: Request) {
  try {
    const raw = await req.json();
    // Un equipo nuevo: vacío o como copia de otro
    if (raw?.action === "create") {
      const c = createSchema.parse(raw);
      return NextResponse.json(await createTeam({ name: c.name, description: c.description, from: c.from }));
    }
    const b = schema.parse(raw);
    if (b.action === "install") return NextResponse.json(await addPackTeam(b.name));
    return NextResponse.json(b.action === "default" ? await chooseDefaultTeam(b.name) : await uninstallTeam(b.name));
  } catch (err) {
    return errorResponse(err);
  }
}
