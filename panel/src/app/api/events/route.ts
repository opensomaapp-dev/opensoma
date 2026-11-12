import { getProjectRoot } from "@/lib/fs/packs-fs";
import { alCambiar, TEMAS, vigia } from "@/lib/live/watcher";

export const dynamic = "force-dynamic";

/** Un comentario cada tanto para que nada en el medio corte la conexión por inactividad. */
const LATIDO_MS = 25_000;

/**
 * GET → Server-Sent Events con lo que cambia en el proyecto: `{ tema, v }` (ver `lib/live/watcher.ts`). El navegador
 * (`VivoProvider`) vuelve a pedir solo las pantallas de ese tema, en vez de preguntar todo cada pocos segundos. Al
 * conectarse manda las versiones actuales (`hola`), así sabe si se perdió algo mientras estaba desconectado.
 */
export async function GET(req: Request) {
  const root = getProjectRoot();
  const enc = new TextEncoder();
  let cerrar = () => {};
  const stream = new ReadableStream({
    start(controller) {
      const enviar = (texto: string) => {
        try {
          controller.enqueue(enc.encode(texto));
        } catch {
          cerrar();
        }
      };
      const versiones = vigia(root).versions;
      enviar(`event: hola\ndata: ${JSON.stringify(Object.fromEntries(TEMAS.map((t) => [t, versiones[t]])))}\n\n`);
      const dejar = alCambiar(root, (tema, v) => enviar(`data: ${JSON.stringify({ tema, v })}\n\n`));
      const latido = setInterval(() => enviar(`: latido\n\n`), LATIDO_MS);
      cerrar = () => {
        dejar();
        clearInterval(latido);
        try {
          controller.close();
        } catch {}
      };
      req.signal.addEventListener("abort", () => cerrar());
    },
    cancel() {
      cerrar();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" },
  });
}
