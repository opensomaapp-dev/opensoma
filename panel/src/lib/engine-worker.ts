import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { tr } from "@/i18n/text";

/**
 * Trabajo lento del motor fuera del servidor del panel.
 *
 * El servidor de Next atiende todo en un solo hilo: una función del motor que corre programas con spawnSync (ver con
 * qué cuenta está cada herramienta, buscar las instaladas con where.exe, el chequeo del doctor) o que lee cientos de
 * registros (el consumo de IA) lo frena entero, y mientras tanto no carga ninguna otra pantalla ni responde ningún
 * botón. Acá esa función corre en un proceso de Node aparte y el servidor sigue libre.
 *
 * Solo para funciones del motor (`src/…`, archivos .mjs) con argumentos y resultado en JSON.
 */

/** El motor: el panel corre con cwd en panel/ y el motor está al lado, en engine/ (lo mismo que asume frameworkPackRoot). */
const ENGINE_SRC = path.resolve(process.cwd(), "..", "engine", "src");
const MARK = "\u0000opensoma-resultado\u0000";

// Corre en el proceso aparte: lee el pedido por stdin, llama a la función y devuelve el resultado después de la marca
// (lo que el motor imprima antes no se confunde con el resultado)
const SCRIPT = `
const chunks = [];
process.stdin.on("data", (c) => chunks.push(c));
process.stdin.on("end", async () => {
  const { file, fn, args } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  const { pathToFileURL } = await import("node:url");
  let out;
  try {
    const mod = await import(pathToFileURL(file).href);
    out = { ok: true, value: await mod[fn](...args) };
  } catch (err) {
    out = { ok: false, message: err && err.message ? err.message : String(err) };
  }
  process.stdout.write(${JSON.stringify(MARK)} + JSON.stringify(out ?? { ok: true, value: null }), () => process.exit(0));
});
`;

/**
 * Llama a `fn` del módulo del motor `module` (relativo a src/, ej. "run/doctor.mjs") en un proceso aparte.
 * @param timeoutMs  si tarda más, se corta y falla (el panel muestra el error en esa tarjeta, no se cuelga)
 */
export function engineCall<T>(module: string, fn: string, args: unknown[] = [], { timeoutMs = 120_000 } = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    // El servidor del panel puede ser el ejecutable de Electron: así corre como Node
    const child = spawn(process.execPath, ["--input-type=module", "-e", SCRIPT], {
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d.toString()));
    child.stderr.on("data", (d) => (err += d.toString()));
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(tr("{fn} tardó más de {v2} s", { fn, v2: Math.round(timeoutMs / 1000) })));
    }, timeoutMs);
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", () => {
      clearTimeout(timer);
      const at = out.lastIndexOf(MARK);
      if (at < 0) return reject(new Error(err.trim().split("\n").slice(-3).join(" ") || tr("{fn} terminó sin respuesta", { fn })));
      try {
        const r = JSON.parse(out.slice(at + MARK.length));
        if (r.ok) resolve(r.value as T);
        else reject(new Error(r.message));
      } catch (e) {
        reject(e);
      }
    });
    child.stdin.end(JSON.stringify({ file: path.join(ENGINE_SRC, module), fn, args }));
  });
}

type Entry = { at: number; value?: unknown; pending?: Promise<unknown> };
// En globalThis: Next arma un paquete por ruta y cada uno tendría su propia copia (y su propia caché vacía)
const g = globalThis as unknown as { __opensomaEngineCache?: Map<string, Entry> };
const cache = (g.__opensomaEngineCache ??= new Map());

/** Dónde se guarda lo recordado que sobrevive a reiniciar el panel (de la persona, no del proyecto). */
const diskDir = () => path.join(process.env.OPENSOMA_HOME || path.join(os.homedir(), ".opensoma"), "cache", "panel");
const diskFile = (key: string) => path.join(diskDir(), `${key.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 120)}.json`);

function fromDisk(key: string): Entry | null {
  try {
    const d = JSON.parse(fs.readFileSync(diskFile(key), "utf8")) as { at: number; value: unknown };
    return typeof d?.at === "number" && d.value !== undefined ? { at: d.at, value: d.value } : null;
  } catch {
    return null;
  }
}

function toDisk(key: string, at: number, value: unknown) {
  try {
    fs.mkdirSync(diskDir(), { recursive: true });
    // Primero a un archivo aparte y después se renombra: nunca queda uno a medio escribir
    const file = diskFile(key);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ at, value }));
    fs.renameSync(`${file}.tmp`, file);
  } catch {
    // Es solo para arrancar más rápido: si no se puede guardar, se calcula como siempre
  }
}

/**
 * Como engineCall, pero recordando el resultado (patrón *stale-while-revalidate*): si hay uno, se devuelve al instante
 * (aunque sea viejo) y, si pasó `maxAgeMs`, se renueva por detrás para el próximo pedido. Dos pedidos a la vez
 * comparten la misma llamada. Para datos que cambian poco y tardan en calcularse (herramientas instaladas, sus
 * cuentas, el consumo).
 * - `persist`: también se guarda en disco (`~/.opensoma/cache/panel/`), así al reiniciar el panel la primera pantalla
 *   no espera (muestra lo último y lo renueva por detrás).
 * - `onFresh`: se llama cuando llega un valor nuevo (para avisarle a las pantallas, ver `lib/live/`).
 */
export async function cachedEngineCall<T>(
  key: string,
  maxAgeMs: number,
  call: () => Promise<T>,
  { persist = false, onFresh }: { persist?: boolean; onFresh?: (value: T) => void } = {},
): Promise<T> {
  let e = cache.get(key);
  if (!e && persist) {
    const d = fromDisk(key);
    if (d) cache.set(key, (e = d));
  }
  const refresh = () => {
    const pending = call()
      .then((value) => {
        const at = Date.now();
        cache.set(key, { at, value });
        if (persist) toDisk(key, at, value);
        try {
          onFresh?.(value);
        } catch {}
        return value;
      })
      .finally(() => {
        const now = cache.get(key);
        if (now?.pending === pending) cache.set(key, { at: now.at, value: now.value });
      });
    cache.set(key, { at: e?.at ?? 0, value: e?.value, pending });
    return pending;
  };
  if (e && "value" in e && e.value !== undefined) {
    if (Date.now() - e.at > maxAgeMs && !e.pending) refresh().catch(() => {});
    return e.value as T;
  }
  return (e?.pending as Promise<T> | undefined) ?? refresh();
}

/** Olvida lo recordado, también en disco (ej. después de "Volver a revisar" o de instalar algo: el próximo espera). */
export function forgetEngineCache(prefix: string) {
  for (const k of [...cache.keys()]) if (k.startsWith(prefix)) cache.delete(k);
  try {
    const start = path.basename(diskFile(prefix)).replace(/\.json$/, "");
    for (const f of fs.readdirSync(diskDir())) if (f.startsWith(start)) fs.rmSync(path.join(diskDir(), f), { force: true });
  } catch {}
}

/** Marca lo recordado como viejo: el próximo pedido lo devuelve igual, pero lo renueva por detrás. */
export function staleEngineCache(prefix: string) {
  for (const [k, e] of cache) if (k.startsWith(prefix) && !e.pending) cache.set(k, { ...e, at: 0 });
}
