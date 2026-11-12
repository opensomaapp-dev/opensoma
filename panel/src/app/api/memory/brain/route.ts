import { NextResponse } from "next/server";
import { cachedEngineCall, engineCall } from "@/lib/engine-worker";
import { errorResponse } from "@/lib/api/route-errors";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

const MIN = 60_000;
const bad = (message: string) => NextResponse.json({ message }, { status: 400 });
const okText = (s: string | null, max = 400) => !!s && s.length <= max && !s.includes("..") && !s.includes("\0");

/**
 * El cerebro del proyecto (`src/map/brain.mjs` y `relations.mjs`). Todo corre en un proceso aparte (arma el mapa y
 * lee los archivos o las sesiones) y queda recordado un minuto.
 *
 * - (sin parámetros) → áreas, uniones por lo que se leyó junto, notas por área
 * - `?area=` → esa área por dentro
 * - `?vista=arquitectura` → áreas y cuánto usa cada una a las otras
 * - `?vista=archivos` → los archivos del mapa (árbol de Explorar)
 * - `?archivo=` → un archivo: contenido, lo que define, a quién usa, quién lo usa e impacto
 * - `?galaxia=<nombre>&ruta=&dir=both|in|out&capas=1..3` → quién usa esa definición y qué usa
 * - `?simbolos=<texto>` → definiciones para buscar; `?vista=populares` → las más nombradas
 */
export async function GET(req: Request) {
  try {
    const root = getProjectRoot();
    const q = new URL(req.url).searchParams;
    const call = <T,>(key: string, fn: string, args: unknown[], mod = "map/relations.mjs") =>
      cachedEngineCall<T>(`cerebro:${root}:${key}`, MIN, () => engineCall<T>(mod, fn, [root, ...args]));

    const area = q.get("area");
    if (area !== null) return okText(area) ? NextResponse.json(await call(`area:${area}`, "brainArea", [area], "map/brain.mjs")) : bad(tr("Área inválida"));
    const archivo = q.get("archivo");
    if (archivo !== null) return okText(archivo, 1000) ? NextResponse.json(await call(`archivo:${archivo}`, "fileView", [archivo])) : bad(tr("Archivo inválido"));
    const galaxia = q.get("galaxia");
    if (galaxia !== null) {
      const ruta = q.get("ruta") || null;
      const dir = q.get("dir") ?? "both";
      const capas = Number(q.get("capas") ?? 1);
      if (!/^[A-Za-z_$][\w$]{0,200}$/.test(galaxia) || (ruta && !okText(ruta, 1000)) || !["both", "in", "out"].includes(dir) || !(capas >= 1 && capas <= 3)) return bad(tr("Pedido inválido"));
      return NextResponse.json(await call(`galaxia:${galaxia}:${ruta}:${dir}:${capas}`, "galaxy", [{ name: galaxia, path: ruta, direction: dir, layers: capas }]));
    }
    const simbolos = q.get("simbolos");
    if (simbolos !== null) return simbolos.length <= 100 ? NextResponse.json(await call(`simbolos:${simbolos}`, "findSymbols", [simbolos])) : bad(tr("Búsqueda muy larga"));
    const vista = q.get("vista");
    if (vista === "arquitectura") return NextResponse.json(await call("arquitectura", "architecture", []));
    if (vista === "archivos") return NextResponse.json(await call("archivos", "mapFiles", []));
    if (vista === "populares") return NextResponse.json(await call("populares", "popularSymbols", []));
    return NextResponse.json(await call("grafo", "brainGraph", [], "map/brain.mjs"));
  } catch (err) {
    return errorResponse(err);
  }
}
