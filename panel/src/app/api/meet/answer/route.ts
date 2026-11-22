import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { engineCall } from "@/lib/engine-worker";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { whoFrom } from "@/lib/who";
import { tr } from "@/i18n/text";

/**
 * **El Vos que contesta en Meet** (`board/meet-answer.mjs` del motor): cuando le hablan a esta oficina y no hay nadie
 * para atender, la IA por defecto de esta PC contesta con lo que la oficina sabe (el tablero, sus sesiones, sus
 * tareas y los archivos del proyecto), en un paso de solo lectura. Lo pide la pantalla de esta PC; no está en la
 * lista de lo que puede pedir el celular ni otra PC (a ellos les llega la respuesta por la línea de Meet).
 */
/** ¿Esta PC contesta sola? El mismo interruptor de los pedidos entre oficinas (por PC y por proyecto). */
function autoOn(): boolean {
  try {
    return JSON.parse(fs.readFileSync(path.join(getProjectRoot(), ".opensoma", "tablero", "pedidos", "config.json"), "utf8"))?.auto !== false;
  } catch {
    return true;
  }
}

/** GET → si esta oficina contesta sola. */
export async function GET() {
  return NextResponse.json({ auto: autoOn() });
}

const schema = z.object({
  text: z.string().trim().min(2, tr("Falta la pregunta")).max(2000),
  history: z.array(z.object({ mine: z.boolean(), text: z.string().max(2000) })).max(20).optional(),
});

/** POST → la respuesta del Vos a lo que le preguntan: `{ text, kind }` (`kind`: `tablero`, `ia` o `no` si no supo). */
export async function POST(req: Request) {
  try {
    const body = schema.parse(await req.json());
    if (!autoOn()) return NextResponse.json({ message: tr("Esta oficina no contesta sola: está apagado en Pisos → Pedidos entre oficinas") }, { status: 409 });
    const floor = whoFrom(req).floor ?? os.hostname();
    // (corre una herramienta: va en un proceso aparte, y puede tardar)
    const answer = await engineCall<{ text: string; kind: "tablero" | "ia" | "no" }>("board/meet-answer.mjs", "answerMeet", [getProjectRoot(), { text: body.text, history: body.history ?? [], floor }], { timeoutMs: 8 * 60_000 });
    return NextResponse.json(answer);
  } catch (err) {
    if (err instanceof z.ZodError) return NextResponse.json({ message: err.issues[0]?.message ?? tr("Datos inválidos") }, { status: 400 });
    console.error(err);
    return NextResponse.json({ message: tr("No se pudo contestar") }, { status: 500 });
  }
}
