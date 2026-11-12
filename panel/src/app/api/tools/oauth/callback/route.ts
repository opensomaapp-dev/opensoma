import { NextResponse } from "next/server";
import { finishOAuth, loginIsExternal } from "@/lib/fs/tools-fs";
import { tr } from "@/i18n/text";

/**
 * Vuelta del login (Notion, Linear…): el servicio redirige acá con ?code&state.
 * Se canjea el código y se vuelve a Integraciones mostrando el resultado.
 *
 * Si el login se abrió desde Studio, quedó en el navegador del sistema: ahí no se abre el panel (sería una copia
 * web de opensoma), solo se avisa que vuelva a Studio, que se entera solo de la conexión.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const host = req.headers.get("host");
  const back = new URL("/integrations", host ? `http://${host}` : url.origin);
  const state = url.searchParams.get("state") ?? "";
  const external = loginIsExternal(state);
  const error = url.searchParams.get("error");
  let name = "";
  let failure: string | null = null;
  if (error) {
    failure = url.searchParams.get("error_description") ?? error;
  } else {
    try {
      ({ name } = await finishOAuth(state, url.searchParams.get("code") ?? ""));
    } catch (err) {
      failure = err instanceof Error ? err.message : String(err);
    }
  }
  if (external) return backToStudio(name, failure);
  if (failure) back.searchParams.set("error", failure);
  else back.searchParams.set("conectado", name);
  return NextResponse.redirect(back);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function backToStudio(name: string, failure: string | null) {
  const title = failure ? tr("No se pudo conectar") : tr("{v1} quedó conectada", { v1: name ? name.charAt(0).toUpperCase() + name.slice(1) : "La herramienta" });
  const text = failure
    ? tr("{failure}<br><br>Volvé a <b>opensoma Studio</b> y apretá <b>Conectar</b> de nuevo.", { failure: esc(failure) })
    : tr("Ya podés cerrar esta pestaña y volver a <b>opensoma Studio</b>: la herramienta aparece conectada sola.");
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>opensoma · ${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#000;color:#e8eaed;font:16px/1.5 system-ui,sans-serif}
main{max-width:440px;padding:32px;text-align:center}.i{font-size:44px;color:${failure ? "#d16560" : "#3d9a68"}}h1{font-size:22px;margin:8px 0}p{color:#a0a8b0}</style>
</head><body><main><div class="i">${failure ? "&#10007;" : "&#10003;"}</div><h1>${esc(title)}</h1><p>${text}</p></main>
<script>setTimeout(function(){window.close()},4000)</script></body></html>`;
  return new NextResponse(html, { status: failure ? 400 : 200, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
