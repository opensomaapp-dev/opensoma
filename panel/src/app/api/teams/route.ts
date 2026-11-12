import { NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api/route-errors";
import { addPackTeam, chooseDefaultTeam, installedTeams, uninstallTeam } from "@/lib/fs/teams-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

/** GET → equipos instalados en el proyecto (el por defecto primero). */
export async function GET() {
  try {
    return NextResponse.json(installedTeams());
  } catch (err) {
    return errorResponse(err);
  }
}

const schema = z.object({ action: z.enum(["default", "remove", "install"]), name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, tr("Equipo inválido")) });

/** POST { action: default | remove | install, name } → elegir el por defecto, quitar uno o sumar uno de un pack. */
export async function POST(req: Request) {
  try {
    const b = schema.parse(await req.json());
    if (b.action === "install") return NextResponse.json(await addPackTeam(b.name));
    return NextResponse.json(b.action === "default" ? await chooseDefaultTeam(b.name) : await uninstallTeam(b.name));
  } catch (err) {
    return errorResponse(err);
  }
}
