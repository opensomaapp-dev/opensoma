import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * El panel es local y sin login (lo levanta opensoma Studio en 127.0.0.1): la API escribe en la biblioteca de opensoma del proyecto (.opensoma/library).
 * Solo se aceptan pedidos hechos desde la propia UI en localhost.
 *
 * - Host local → corta DNS rebinding (un dominio externo apuntando a 127.0.0.1).
 * - Origin / Sec-Fetch-Site → corta CSRF (otra web haciendo POST a 127.0.0.1:3456).
 */
const LOCAL_HOSTNAMES = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

function hostnameOf(hostHeader: string): string {
  const h = hostHeader.trim().toLowerCase();
  if (h.startsWith("[")) {
    const end = h.indexOf("]");
    return end === -1 ? h : h.slice(0, end + 1);
  }
  return h.split(":")[0];
}

function isLocalOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      LOCAL_HOSTNAMES.has(url.hostname.toLowerCase())
    );
  } catch {
    return false;
  }
}

function forbidden(message: string) {
  return NextResponse.json({ message }, { status: 403 });
}

export function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  if (!LOCAL_HOSTNAMES.has(hostnameOf(host))) {
    return forbidden("El panel solo acepta pedidos a localhost");
  }

  // La vuelta del login OAuth llega desde el servicio (Notion, Linear…): es una navegación GET
  // entre sitios por diseño. Solo canjea un código atado a un `state` que generó este panel.
  const isOAuthCallback = request.method === "GET" && request.nextUrl.pathname === "/api/tools/oauth/callback";

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site" && !isOAuthCallback) {
    return forbidden("Pedido desde otro sitio bloqueado");
  }

  const origin = request.headers.get("origin");
  if (origin && origin !== "null" && !isLocalOrigin(origin) && !isOAuthCallback) {
    return forbidden("Origen no permitido");
  }

  // Un Origin "null" (iframe sandbox, file://) nunca es la interfaz del panel.
  if (origin === "null" && request.method !== "GET" && request.method !== "HEAD") {
    return forbidden("Origen no permitido");
  }

  return NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
