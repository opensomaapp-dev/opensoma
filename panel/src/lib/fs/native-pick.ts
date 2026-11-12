import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

const execFileAsync = promisify(execFile);

function cliPath(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(process.cwd(), "scripts", "native-pick-cli.cjs"),
    path.resolve(here, "../../../scripts/native-pick-cli.cjs"),
    path.resolve(here, "../../../../scripts/native-pick-cli.cjs"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new ApiError(
    `No se encontró scripts/native-pick-cli.cjs (cwd=${process.cwd()})`,
    500,
  );
}

/**
 * Abre el diálogo nativo del SO con @bindrs/rfd en un proceso Node aparte.
 * Solo archivos .zip / .rar (sin carpetas).
 */
async function runNativePick(kind: "archive" | "document"): Promise<string | null> {
  const script = cliPath();
  const initial = getProjectRoot();
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [script, kind, initial],
      {
        cwd: path.dirname(path.dirname(script)), // la carpeta del panel
        windowsHide: false,
        timeout: 300_000,
        maxBuffer: 1024 * 1024,
        encoding: "utf8",
        env: { ...process.env },
      },
    );
    if (stderr?.trim()) {
      const selected = String(stdout ?? "").trim();
      if (!selected) {
        throw new ApiError(stderr.trim(), 500);
      }
    }
    const selected = String(stdout ?? "").trim();
    return selected || null;
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === 2) {
      throw new ApiError(
        tr("Falta @bindrs/rfd. Corré npm install en panel/"),
        500,
      );
    }
    if (err instanceof ApiError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    if (
      err &&
      typeof err === "object" &&
      "stdout" in err &&
      String((err as { stdout?: string }).stdout ?? "").trim() === "" &&
      "status" in err &&
      (err as { status?: number }).status === 0
    ) {
      return null;
    }
    throw new ApiError(
      tr("No se pudo abrir el selector nativo. {message}", { message }),
      500,
    );
  }
}

export async function pickArchiveNative(): Promise<string | null> {
  return runNativePick("archive");
}

/** Uno o varios archivos de cualquier carpeta (la especificación de una orden), empezando en el proyecto. */
export async function pickDocumentsNative(): Promise<string[]> {
  const out = await runNativePick("document");
  return (out ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** @deprecated Use pickArchiveNative */
export async function pickZipNative(): Promise<string | null> {
  return pickArchiveNative();
}
