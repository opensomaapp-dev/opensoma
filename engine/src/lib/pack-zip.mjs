import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import JSZip from "jszip";
import { PACK_CONTENT, hasPackContent } from "./pack.mjs";

/**
 * True if path is a pack archive (.zip or .rar).
 */
export function isPackArchivePath(packPath) {
  return typeof packPath === "string" && /\.(zip|rar)$/i.test(packPath.trim());
}

/** @deprecated Use isPackArchivePath */
export function isPackZipPath(packPath) {
  return isPackArchivePath(packPath);
}

/**
 * Extract a training-pack .zip/.rar into a temp dir and return the pack root
 * (folder that contains PACK.json + .opensoma/).
 *
 * Archive layout expected (export del panel):
 *   java/PACK.json
 *   java/.opensoma/...
 * or flat:
 *   PACK.json
 *   .opensoma/...
 * Los packs de antes traen `.opencode/` en vez de `.opensoma/`: se aceptan igual.
 *
 * Caller must call cleanup() when done.
 */
export async function extractPackArchive(archivePath) {
  const abs = resolve(archivePath);
  if (!existsSync(abs) || !statSync(abs).isFile()) {
    throw new Error(`Archivo no encontrado: ${abs}`);
  }

  if (/\.rar$/i.test(abs)) {
    return extractPackRar(abs);
  }

  if (!/\.zip$/i.test(abs)) {
    throw new Error(`El pack debe ser un .zip o .rar: ${abs}`);
  }

  return extractPackZip(abs);
}

/**
 * Extract a training-pack .rar into a temp dir and return the pack root.
 */
export async function extractPackRar(rarPath) {
  const abs = resolve(rarPath);
  if (!existsSync(abs) || !statSync(abs).isFile()) {
    throw new Error(`Rar no encontrado: ${abs}`);
  }

  const { createExtractorFromData } = await import("node-unrar-js");
  const data = readFileSync(abs);
  const extractor = await createExtractorFromData({
    data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
  });

  const tmpRoot = mkdtempSync(join(tmpdir(), "opensoma-pack-"));
  try {
    const { files } = extractor.extract({});
    let added = 0;
    for (const file of files) {
      const header = file.fileHeader;
      if (!header || header.flags?.directory) continue;
      const safe = String(header.name || "")
        .replace(/^[/\\]+/, "")
        .replace(/\\/g, "/");
      if (!safe || safe.includes("..")) {
        throw new Error(`Entrada de rar inválida: ${header.name}`);
      }
      if (!file.extraction) continue;
      const dest = join(tmpRoot, ...safe.split("/"));
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, Buffer.from(file.extraction));
      added += 1;
    }
    if (!added) {
      throw new Error(`Rar vacío: ${abs}`);
    }

    const packRoot = findPackRootInExtract(tmpRoot);
    return {
      packRoot,
      cleanup: () => {
        try {
          rmSync(tmpRoot, { recursive: true, force: true });
        } catch {
          /* ignore */
        }
      },
    };
  } catch (err) {
    try {
      rmSync(tmpRoot, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    throw err;
  }
}

/**
 * Extract a training-pack .zip into a temp dir and return the pack root.
 * Prefer extractPackArchive for new callers.
 */
export async function extractPackZip(zipPath) {
  const abs = resolve(zipPath);
  if (!existsSync(abs) || !statSync(abs).isFile()) {
    throw new Error(`Zip no encontrado: ${abs}`);
  }

  const zip = await JSZip.loadAsync(readFileSync(abs));
  const tmpRoot = mkdtempSync(join(tmpdir(), "opensoma-pack-"));

  try {
    const names = Object.keys(zip.files);
    if (!names.length) {
      throw new Error(`Zip vacío: ${abs}`);
    }

    for (const name of names) {
      const entry = zip.files[name];
      if (entry.dir) continue;
      // Normalize zip paths (always /)
      const safe = name.replace(/^[/\\]+/, "").replace(/\\/g, "/");
      if (!safe || safe.includes("..")) {
        throw new Error(`Entrada de zip inválida: ${name}`);
      }
      const dest = join(tmpRoot, ...safe.split("/"));
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, await entry.async("nodebuffer"));
    }

    const packRoot = findPackRootInExtract(tmpRoot);
    return {
      packRoot,
      cleanup: () => {
        try {
          rmSync(tmpRoot, { recursive: true, force: true });
        } catch {
          /* ignore */
        }
      },
    };
  } catch (err) {
    try {
      rmSync(tmpRoot, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    throw err;
  }
}

/**
 * Zip a pack directory so the archive root is `<packName>/...`
 * (listo para importar en Proyecto → Packs).
 */
export async function zipPackDirectory(packRoot, outZipPath) {
  const root = resolve(packRoot);
  if (!existsSync(join(root, "PACK.json"))) {
    throw new Error(`No es un pack (falta PACK.json): ${root}`);
  }
  if (!hasPackContent(root)) {
    throw new Error(`Pack incompleto (falta ${PACK_CONTENT}/): ${root}`);
  }

  const packName = basename(root);
  const zip = new JSZip();
  await addDirToZip(zip, root, packName);

  const buf = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  mkdirSync(dirname(resolve(outZipPath)), { recursive: true });
  writeFileSync(resolve(outZipPath), buf);
  return resolve(outZipPath);
}

async function addDirToZip(zip, dir, prefix) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git") continue;
    const full = join(dir, name);
    const rel = `${prefix}/${name}`.replace(/\\/g, "/");
    if (statSync(full).isDirectory()) {
      await addDirToZip(zip, full, rel);
    } else {
      zip.file(rel, readFileSync(full));
    }
  }
}

function findPackRootInExtract(tmpRoot) {
  const found = [];

  function walk(dir, depth) {
    if (depth > 12) return;
    if (existsSync(join(dir, "PACK.json")) && hasPackContent(dir)) {
      found.push(dir);
      return;
    }
    let kids;
    try {
      kids = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of kids) {
      const p = join(dir, name);
      try {
        if (statSync(p).isDirectory()) walk(p, depth + 1);
      } catch {
        /* ignore */
      }
    }
  }

  walk(tmpRoot, 0);

  if (found.length === 1) return found[0];
  if (found.length === 0) {
    throw new Error(
      `El archivo no contiene un training pack (se espera PACK.json + ${PACK_CONTENT}/).`,
    );
  }
  throw new Error(
    `El archivo tiene varios packs (${found.map((p) => basename(p)).join(", ")}). Exportá un solo pack.`,
  );
}
