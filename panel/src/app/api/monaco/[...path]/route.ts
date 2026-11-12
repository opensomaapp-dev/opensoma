import fs from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";

/**
 * Los archivos del editor (Monaco, el de VS Code) salen de node_modules: funciona sin internet y sin copiar nada.
 * Solo sirve lo que está dentro de monaco-editor/min/vs.
 */
const BASE = path.resolve(process.cwd(), "node_modules", "monaco-editor", "min", "vs");
const TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".ttf": "font/ttf",
  ".json": "application/json",
  ".svg": "image/svg+xml",
};

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const parts = (await params).path ?? [];
  if (parts.some((x) => x === ".." || x.includes("\\"))) return new Response("No", { status: 400 });
  const file = path.resolve(BASE, ...parts);
  if (!file.startsWith(BASE + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response("No existe", { status: 404 });
  return new Response(fs.readFileSync(file), {
    headers: { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
