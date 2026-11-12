import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/route-errors";
import { observability } from "@/lib/fs/observability-fs";

export const dynamic = "force-dynamic";

/**
 * GET ?desde=AAAA-MM-DD&hasta=AAAA-MM-DD&herramientas=a,b&origenes=sesion,chat&equipos=x,y&sesiones=id1,id2&pagina=N
 * → consumo de IA del proyecto (todas sus sesiones, o las de esos equipos o esas sesiones).
 */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams;
    const list = (k: string) => (q.get(k) ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    return NextResponse.json(
      await observability({
        from: q.get("desde"),
        to: q.get("hasta"),
        tools: list("herramientas"),
        sources: list("origenes"),
        teams: list("equipos"),
        sessions: list("sesiones"),
        page: q.get("pagina") ? Number(q.get("pagina")) || 1 : undefined,
      }),
    );
  } catch (err) {
    return errorResponse(err);
  }
}
