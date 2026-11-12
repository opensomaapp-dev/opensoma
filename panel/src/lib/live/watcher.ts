import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * El vigía: avisa **qué cambió** en el proyecto (y en `~/.opensoma`) apenas cambia, para que el panel no tenga que
 * preguntar todo cada pocos segundos.
 *
 * Patrón: invalidación por eventos. Un único `fs.watch` por carpeta (recursivo en `.opensoma`) traduce cada archivo
 * que cambia a un **tema** (`sesiones`, `tablero`, `consumo`…) y le sube la **versión** a ese tema. Con eso:
 *  - el servidor recuerda cada cálculo junto con las versiones de los temas que lee (`memo.ts`): mientras no cambien,
 *    lo devuelve al instante sin volver a leer nada;
 *  - el navegador escucha los cambios por Server-Sent Events (`/api/events`) y vuelve a pedir solo lo que cambió.
 *
 * Los avisos se juntan (200 ms por tema): una sesión escribe muchas líneas seguidas y alcanza con un aviso.
 * Si el sistema no deja vigilar (Linux con Node 18 no tiene `recursive`), se mira cada 3 s si cambió la fecha de los
 * archivos que importan (más lento, pero anda igual). Solo lee: nunca escribe en el proyecto.
 */

export const TEMAS = ["sesiones", "consumo", "tablero", "equipo", "chats", "integraciones", "planes", "herramientas", "git", "specs", "memoria"] as const;
export type Tema = (typeof TEMAS)[number];

type Estado = {
  root: string;
  versions: Record<Tema, number>;
  emitter: EventEmitter;
  close: () => void;
};

/** Junta los avisos de un tema que llegan seguidos (una sesión escribe muchas líneas en un segundo). */
const JUNTAR_MS = 200;
const POLL_MS = 3000;

// En globalThis: Next arma un paquete por ruta y cada uno tendría su propia copia del módulo; el vigía es uno solo
const g = globalThis as unknown as { __opensomaVigia?: Map<string, Estado> };
const vigias = (g.__opensomaVigia ??= new Map());

const home = () => process.env.OPENSOMA_HOME || path.join(os.homedir(), ".opensoma");

/** A qué temas toca un archivo de `.opensoma` (ruta relativa con `/`). */
export function temasDeOpensoma(rel: string): Tema[] {
  const p = rel.replace(/\\/g, "/");
  if (p.startsWith("runs/")) {
    // Los pasos y la actividad cambian el consumo; el estado y las consultas, la sesión
    const t: Tema[] = ["sesiones"];
    if (/\/(events\.jsonl|steps\/)/.test(p) || /\/steps$/.test(p)) t.push("consumo");
    if (/\/chats?\//.test(p)) t.push("chats");
    return t;
  }
  if (p.startsWith("board")) return ["tablero"];
  if (p.startsWith("chats")) return ["chats"];
  if (p.startsWith("oauth")) return ["integraciones"];
  if (p.startsWith("library") || p.startsWith("versions") || p === "team.lock.json") return ["equipo"];
  if (p === "memoria.json" || p === "mapa.json") return ["memoria"];
  if (p === "observabilidad.json") return ["consumo"];
  return [];
}

/** A qué temas toca un archivo de la raíz del proyecto. */
export function temasDeRaiz(name: string): Tema[] {
  if (name === "team.yaml" || name === "project.yaml" || name === "packs") return ["equipo", "integraciones"];
  if (name === ".mcp.json" || name === "opencode.json" || name === "kilo.json") return ["integraciones"];
  if (name === "specs") return ["specs"];
  return [];
}

/** A qué temas toca un archivo de `~/.opensoma` (lo de la persona, no del proyecto). */
export function temasDeHome(name: string): Tema[] {
  if (name === "usage.json" || name === "limits.json") return ["planes", "herramientas"];
  if (name.startsWith("cuentas") || name === "auth.json") return ["herramientas"];
  if (name === "secrets.json") return ["integraciones"];
  return [];
}

function arrancar(root: string): Estado {
  const versions = Object.fromEntries(TEMAS.map((t) => [t, 1])) as Record<Tema, number>;
  const emitter = new EventEmitter();
  emitter.setMaxListeners(200);
  const pendientes = new Map<Tema, ReturnType<typeof setTimeout>>();
  const tocar = (temas: Tema[]) => {
    for (const t of temas) {
      if (pendientes.has(t)) continue;
      pendientes.set(
        t,
        setTimeout(() => {
          pendientes.delete(t);
          versions[t] += 1;
          emitter.emit("cambio", t, versions[t]);
        }, JUNTAR_MS),
      );
    }
  };
  const cierres: (() => void)[] = [];
  const vigilar = (dir: string, recursive: boolean, clasificar: (rel: string) => Tema[]) => {
    if (!fs.existsSync(dir)) return false;
    try {
      // La ruta larga, siempre: en Windows, vigilar una carpeta nombrada con su nombre corto (`C:\Users\PC-LAP~1\…`)
      // hace que libuv corte el proceso entero (assert en fs-event.c: el archivo que cambió no empieza con la carpeta)
      const real = fs.realpathSync.native(dir);
      const w = fs.watch(real, { recursive, persistent: false }, (_ev, file) => {
        // Sin nombre de archivo (algunos sistemas): no se sabe qué fue, se avisa todo lo de esa carpeta
        if (!file) return tocar(clasificar("*"));
        tocar(clasificar(String(file)));
      });
      w.on("error", () => {});
      cierres.push(() => w.close());
      return true;
    } catch {
      return false;
    }
  };
  const opensoma = path.join(root, ".opensoma");
  const todos = (f: (rel: string) => Tema[]) => (rel: string) => (rel === "*" ? [...TEMAS] : f(rel));
  const okOpensoma = vigilar(opensoma, true, todos(temasDeOpensoma));
  vigilar(root, false, todos(temasDeRaiz));
  vigilar(path.join(root, "specs"), true, () => ["specs"]);
  vigilar(path.join(root, ".git"), false, (rel) => (rel === "*" || rel === "HEAD" || rel === "config" ? ["git"] : []));
  vigilar(home(), false, todos(temasDeHome));

  // Sin vigía recursivo: se mira cada 3 s la fecha de los archivos que importan
  if (!okOpensoma) {
    let firma = new Map<string, number>();
    const mirar = () => {
      const nueva = new Map<string, number>();
      const anotar = (f: string) => {
        try {
          nueva.set(f, fs.statSync(f).mtimeMs);
        } catch {}
      };
      try {
        for (const id of fs.readdirSync(path.join(opensoma, "runs"))) {
          for (const f of ["state.json", "events.jsonl"]) anotar(path.join(opensoma, "runs", id, f));
        }
      } catch {}
      for (const d of ["board", "chats", "oauth", "library"]) anotar(path.join(opensoma, d));
      const cambiados = new Set<Tema>();
      for (const [f, m] of nueva) if (firma.get(f) !== m) for (const t of temasDeOpensoma(path.relative(opensoma, f))) cambiados.add(t);
      if (firma.size) tocar([...cambiados]);
      firma = nueva;
    };
    mirar();
    const iv = setInterval(mirar, POLL_MS);
    iv.unref?.();
    cierres.push(() => clearInterval(iv));
  }
  return { root, versions, emitter, close: () => cierres.forEach((c) => c()) };
}

/** El vigía del proyecto `root` (lo arranca la primera vez). */
export function vigia(root: string): Estado {
  let e = vigias.get(root);
  if (!e) {
    e = arrancar(root);
    vigias.set(root, e);
  }
  return e;
}

/** La versión de un grupo de temas: cambia cuando cambia cualquiera de ellos. */
export function versionDe(root: string, temas: readonly Tema[]): string {
  const v = vigia(root).versions;
  return temas.map((t) => v[t]).join(".");
}

/** Avisa a mano que cambió un tema (algo que no deja rastro en un archivo, ej. terminó de revisar las herramientas). */
export function avisar(root: string, tema: Tema) {
  const e = vigia(root);
  e.versions[tema] += 1;
  e.emitter.emit("cambio", tema, e.versions[tema]);
}

/** Escucha los cambios; devuelve cómo dejar de escuchar. */
export function alCambiar(root: string, fn: (tema: Tema, version: number) => void): () => void {
  const e = vigia(root);
  e.emitter.on("cambio", fn);
  return () => e.emitter.off("cambio", fn);
}
