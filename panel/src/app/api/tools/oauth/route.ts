import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { disconnectOAuth, startOAuth } from "@/lib/fs/tools-fs";
import { tr } from "@/i18n/text";

const bodySchema = z.object({
  action: z.enum(["start", "disconnect"]),
  name: z.string().regex(/^[a-z][a-z0-9_-]*$/),
  // true desde opensoma: el login se abre en el navegador del sistema y la vuelta solo avisa "volvé a opensoma"
  external: z.boolean().optional(),
});

/**
 * POST { action: "start", name }      → { authorizeUrl } (el panel abre el login del servicio)
 * POST { action: "disconnect", name } → borra el acceso guardado
 */
export async function POST(req: Request) {
  try {
    const { action, name, external } = bodySchema.parse(await req.json());
    if (action === "disconnect") {
      disconnectOAuth(name);
      return NextResponse.json({ ok: true });
    }
    // Volver al mismo panel que inició el login, con la misma dirección y puerto que usa el navegador
    // (el Host ya lo validó proxy.ts como local)
    const host = req.headers.get("host");
    const origin = host ? `http://${host}` : new URL(req.url).origin;
    return NextResponse.json(await startOAuth(name, origin, external));
  } catch (err) {
    if (err instanceof ApiError) return NextResponse.json({ message: err.message }, { status: err.status });
    if (err instanceof z.ZodError) return NextResponse.json({ message: tr("Pedido inválido") }, { status: 400 });
    console.error(err);
    return NextResponse.json({ message: tr("No se pudo iniciar la conexión") }, { status: 500 });
  }
}
