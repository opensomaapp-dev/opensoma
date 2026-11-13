import { NextResponse } from "next/server";
import { z } from "zod";
import { loadTeam } from "@opensoma/team/build.mjs";
import { SECRET_NAME, deleteSecret, listSecrets, migrateLegacySecret, secretsNeededBy, setSecret } from "@opensoma/lib/secrets.mjs";
import { ApiError } from "@/lib/api/client";
import { errorResponse } from "@/lib/api/route-errors";
import { cachedEngineCall, engineCall } from "@/lib/engine-worker";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

/** GET → claves guardadas (sin valores: solo los últimos 4 caracteres) y las que pide el equipo. */
export async function GET() {
  try {
    const root = getProjectRoot();
    let needed: { name: string; tools: string[]; roles: string[] }[] = [];
    try {
      needed = secretsNeededBy(loadTeam(root));
    } catch {
      /* sin equipo (o con errores): no pide ninguna */
    }
    // Con qué quedan protegidas en este sistema: «dpapi» (Windows), «keychain» (macOS), «secret-service» (Linux) o
    // «file» (sin almacén: solo permisos del archivo). Preguntarlo corre un programa del sistema: en otro proceso
    let protection = process.platform === "win32" ? "dpapi" : "file";
    try {
      protection = await cachedEngineCall<string>("claves:proteccion", 60_000, () => engineCall<string>("lib/secrets.mjs", "secretsProtection", [], { timeoutMs: 30_000 }));
    } catch {
      /* no se pudo preguntar: lo que se sabe por el sistema */
    }
    return NextResponse.json({ items: listSecrets(root), needed, encrypted: protection !== "file", protection, platform: process.platform });
  } catch (err) {
    return errorResponse(err);
  }
}

const name = z.string().regex(SECRET_NAME, tr("Nombre inválido: MAYÚSCULAS, números y _ (ej. NOTION_TOKEN)"));
const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("set"), name, value: z.string().min(1, tr("Pegá el valor de la clave")).max(8000) }),
  z.object({ action: z.literal("delete"), name }),
  z.object({ action: z.literal("migrate"), name }),
]);

/** POST { action: set | delete | migrate, name, value? }. El valor nunca se devuelve. */
export async function POST(req: Request) {
  try {
    const body = bodySchema.parse(await req.json());
    try {
      if (body.action === "set") setSecret(body.name, body.value);
      else if (body.action === "migrate") migrateLegacySecret(getProjectRoot(), body.name);
      else deleteSecret(body.name);
    } catch (err) {
      throw new ApiError(err instanceof Error ? err.message : String(err), 400);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
