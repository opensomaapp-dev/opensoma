/**
 * Quién puede llamar a la API del panel. El panel es local y sin login (lo levanta opensoma en 127.0.0.1) y su API hace
 * cosas serias (lanza sesiones, guarda claves, instala packs): solo se aceptan pedidos hechos desde **la propia
 * interfaz del panel**. Sin dependencias (lo usa `proxy.ts` y se prueba suelto con `node --test`).
 *
 * - `Host` local → corta el DNS rebinding (un dominio de afuera apuntando a 127.0.0.1).
 * - `Origin` igual al del propio panel, **con su puerto** → corta lo que venga de otra web y también de otra página
 *   servida en la misma máquina (`http://localhost:3000`, el servidor de desarrollo del proyecto que arman los
 *   agentes, con dependencias de terceros). Antes alcanzaba con que fuera «localhost», en cualquier puerto.
 * - `Sec-Fetch-Site`: `cross-site` y `same-site` (otro puerto de localhost es «el mismo sitio» para el navegador) no
 *   pasan. Lo que no viene de un navegador (opensoma, que le reenvía al panel lo que pide el celular) no trae ninguno
 *   de los dos encabezados.
 * - La vuelta del login OAuth llega desde el servicio (Notion, Linear…): es una navegación `GET` entre sitios por
 *   diseño, y solo canjea un código atado a un `state` que generó este panel.
 * - La **credencial** (`expected`, ver `panel-token.ts`): con opensoma, cada pedido tiene que traer el token de este
 *   arranque. Lo anterior frena a las páginas web; esto frena a cualquier otro programa de la PC, que no manda
 *   `Origin` y antes pasaba. La vuelta del OAuth no lo trae (viene del navegador del sistema): la cubre su `state`.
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

export type GuardInput = {
  method: string;
  pathname: string;
  host: string | null;
  origin: string | null;
  fetchSite: string | null;
  /** La credencial de este arranque (`null`: no se exige, el panel abierto sin opensoma para desarrollar). */
  expected?: string | null;
  /** La que trae el pedido (`x-opensoma-token`). */
  given?: string | null;
};

/** Compara dos textos sin cortar en la primera diferencia (que el tiempo de respuesta no delate cuánto coincide). */
function sameSecret(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1));
  return diff === 0;
}

/** `null` si el pedido puede pasar; si no, por qué se rechaza. */
export function guardApiRequest({ method, pathname, host, origin, fetchSite, expected = null, given = null }: GuardInput): string | null {
  const here = (host ?? "").trim().toLowerCase();
  if (!LOCAL_HOSTNAMES.has(hostnameOf(here))) return "El panel solo acepta pedidos a localhost";

  const isOAuthCallback = method === "GET" && pathname === "/api/tools/oauth/callback";
  if (isOAuthCallback) return null;

  if (expected && !(given && sameSecret(given, expected))) return "Este pedido no viene de opensoma";

  if (fetchSite === "cross-site" || fetchSite === "same-site") return "Pedido desde otro sitio bloqueado";

  if (origin && origin !== "null") {
    let from: URL;
    try {
      from = new URL(origin);
    } catch {
      return "Origen no permitido";
    }
    // El mismo servidor: la misma máquina y el mismo puerto que recibió el pedido
    if ((from.protocol !== "http:" && from.protocol !== "https:") || from.host.toLowerCase() !== here) return "Origen no permitido";
  }

  // Un Origin "null" (iframe sandbox, file://) nunca es la interfaz del panel
  if (origin === "null" && method !== "GET" && method !== "HEAD") return "Origen no permitido";
  return null;
}
