import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { guardApiRequest } from "@/lib/request-guard";
import { panelToken } from "@/lib/panel-token";

/**
 * El panel es local y sin login (lo levanta opensoma Studio en 127.0.0.1): la API escribe en la biblioteca de opensoma del proyecto (.opensoma/library).
 * Solo se aceptan pedidos hechos desde la propia interfaz del panel: las reglas están en `lib/request-guard.ts`
 * (Host local, Origin igual al del panel con su puerto, nada entre sitios salvo la vuelta del login OAuth, y la
 * credencial de este arranque si lo levantó Studio).
 */
export function proxy(request: NextRequest) {
  const why = guardApiRequest({
    method: request.method,
    pathname: request.nextUrl.pathname,
    host: request.headers.get("host"),
    origin: request.headers.get("origin"),
    fetchSite: request.headers.get("sec-fetch-site"),
    expected: panelToken(),
    given: request.headers.get("x-opensoma-token"),
  });
  return why ? NextResponse.json({ message: why }, { status: 403 }) : NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
