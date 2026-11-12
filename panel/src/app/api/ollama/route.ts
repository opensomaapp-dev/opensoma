import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { parse as parseYaml } from "yaml";
import { SUGGESTED_MODELS, deleteOllamaModel, listOllamaModels, pullOllamaModel } from "@opensoma/lib/ollama.mjs";
import { ollamaUrl } from "@opensoma/run/runners.mjs";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

/**
 * Modelos del servidor de Ollama del equipo: ver, bajar (con progreso) y borrar.
 * Servidor: ?url= (lo que está escrito en el editor, aunque no se haya guardado), ollama.url de team.yaml o esta PC.
 */
function serverUrl(raw: string | null): string {
  const given = raw?.trim();
  if (given) {
    if (!/^https?:\/\/[^\s/]+(:\d+)?\/?$/.test(given)) throw new Error(tr("La dirección de Ollama debe ser http://<pc>:11434"));
    return given.replace(/\/+$/, "");
  }
  try {
    const team = parseYaml(fs.readFileSync(path.join(getProjectRoot(), "team.yaml"), "utf8")) as { ollama?: { url?: string } | string };
    const url = typeof team?.ollama === "string" ? team.ollama : team?.ollama?.url;
    if (url) return url.replace(/\/+$/, "");
  } catch {
    /* sin team.yaml */
  }
  return ollamaUrl();
}

const fail = (err: unknown, status = 502) => NextResponse.json({ message: err instanceof Error ? err.message : String(err) }, { status });

/** GET ?url= → { url, ok, detail, models, suggested } */
export async function GET(req: Request) {
  let url: string;
  try {
    url = serverUrl(new URL(req.url).searchParams.get("url"));
  } catch (err) {
    return fail(err, 400);
  }
  try {
    const models = await listOllamaModels(url);
    return NextResponse.json({ url, ok: true, detail: `${models.length} modelo(s)`, models, suggested: SUGGESTED_MODELS });
  } catch (err) {
    return NextResponse.json({ url, ok: false, detail: err instanceof Error ? err.message : String(err), models: [], suggested: SUGGESTED_MODELS });
  }
}

/** POST { url?, model } → baja el modelo; responde una línea JSON por avance ({ status, percent }) y al final { done } o { error }. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { url?: string; model?: string };
  let url: string;
  try {
    url = serverUrl(body.url ?? null);
  } catch (err) {
    return fail(err, 400);
  }
  const model = String(body.model ?? "").trim();
  if (!model) return fail(new Error(tr("Falta el nombre del modelo (ej. qwen3:8b)")), 400);
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(enc.encode(`${JSON.stringify(obj)}\n`));
      try {
        let last = -1;
        let lastStatus = "";
        await pullOllamaModel(
          url,
          model,
          (p: { status: string; percent: number | null }) => {
            // Un aviso por cada 1% o cambio de etapa (no miles de líneas)
            if (p.status === lastStatus && (p.percent ?? -1) === last) return;
            last = p.percent ?? -1;
            lastStatus = p.status;
            send(p);
          },
          req.signal,
        );
        send({ done: true, model });
      } catch (err) {
        send({ error: err instanceof Error ? err.message : String(err) });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}

/** DELETE ?url=&model= → borra el modelo del servidor. */
export async function DELETE(req: Request) {
  const params = new URL(req.url).searchParams;
  try {
    const url = serverUrl(params.get("url"));
    const model = params.get("model")?.trim();
    if (!model) return fail(new Error(tr("Falta el modelo")), 400);
    await deleteOllamaModel(url, model);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail(err);
  }
}
