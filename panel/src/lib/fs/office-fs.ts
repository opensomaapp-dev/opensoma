import ExcelJS from "exceljs";
import mammoth from "mammoth";
import { reviewRaw } from "@/lib/fs/revision-fs";
import { tr } from "@/i18n/text";

/**
 * Documentos de oficina para el Revisor: Word como documento (párrafos), Excel como planilla (hojas y celdas) y,
 * en los dos, qué cambió respecto del inicio de la corrida. Los PDF se dibujan en el navegador (pdf.js).
 */

export type DocxBlock = { html: string; text: string; changed: boolean };
export type XlsxSheet = { name: string; rows: string[][]; changed: string[]; truncated: boolean };
export type OfficeView =
  | { type: "docx"; blocks: DocxBlock[]; isNew: boolean }
  | { type: "xlsx"; sheets: XlsxSheet[]; isNew: boolean }
  | { type: "pdf" }
  | { type: "unsupported"; reason: string };

const MAX_ROWS = 300;
const MAX_COLS = 40;
const MAX_SHEETS = 20;

const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/** El HTML que arma mammoth no trae scripts; igual se dejan solo enlaces http(s)/mailto e imágenes embebidas. */
const sanitize = (html: string) =>
  html
    .replace(/<\s*(script|style|iframe|object|embed)[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\shref\s*=\s*"(?!https?:|mailto:|#)[^"]*"/gi, "")
    .replace(/\ssrc\s*=\s*"(?!data:image\/)[^"]*"/gi, "");

/** Bloques de primer nivel (párrafos, títulos, tablas, listas) del HTML de un .docx. */
function blocksOf(html: string) {
  const out: string[] = [];
  const re = /<(p|h[1-6]|table|ul|ol|blockquote)(?=[\s>])[\s\S]*?<\/\1>/gi;
  for (const m of html.matchAll(re)) out.push(m[0]);
  return out;
}

async function docx(buf: Buffer) {
  const { value } = await mammoth.convertToHtml({ buffer: buf });
  return blocksOf(sanitize(value));
}

async function sheets(buf: Buffer): Promise<{ name: string; rows: string[][]; truncated: boolean }[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  return wb.worksheets.slice(0, MAX_SHEETS).map((ws) => {
    const nRows = Math.min(ws.rowCount, MAX_ROWS);
    const nCols = Math.min(ws.columnCount, MAX_COLS);
    const rows: string[][] = [];
    for (let r = 1; r <= nRows; r++) {
      const row = ws.getRow(r);
      const cells: string[] = [];
      for (let c = 1; c <= nCols; c++) {
        let t = "";
        try {
          t = row.getCell(c).text ?? "";
        } catch {
          t = String(row.getCell(c).value ?? "");
        }
        cells.push(t);
      }
      rows.push(cells);
    }
    // Sin filas vacías al final
    while (rows.length && rows[rows.length - 1].every((c) => !c)) rows.pop();
    return { name: ws.name, rows, truncated: ws.rowCount > MAX_ROWS || ws.columnCount > MAX_COLS };
  });
}

/** Letra de columna de planilla (1 → A, 27 → AA). */
export function colName(n: number) {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

/** Vista de un documento de oficina de la entrega, con lo que cambió desde el inicio de la corrida. */
export async function officeView(id: string, file: string): Promise<OfficeView> {
  const ext = file.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return { type: "pdf" };
  if (ext !== "docx" && ext !== "xlsx") {
    return { type: "unsupported", reason: tr("Los archivos .{ext} todavía no se pueden ver acá: abrilo con su aplicación.", { ext }) };
  }
  const after = reviewRaw(id, file, "after") as Buffer | null;
  const before = reviewRaw(id, file, "before") as Buffer | null;
  const current = after ?? before;
  if (!current) return { type: "unsupported", reason: tr("El archivo no existe") };
  try {
    if (ext === "docx") {
      const now = await docx(current);
      const was = before && after ? await docx(before).catch(() => []) : [];
      // Cambiado: un bloque cuyo texto no estaba antes (con repeticiones contadas)
      const left = new Map<string, number>();
      for (const b of was) left.set(textOf(b), (left.get(textOf(b)) ?? 0) + 1);
      const blocks = now.map((html) => {
        const text = textOf(html);
        const n = left.get(text) ?? 0;
        if (n) left.set(text, n - 1);
        return { html, text, changed: Boolean(before && after) && !n };
      });
      return { type: "docx", blocks, isNew: !before };
    }
    const now = await sheets(current);
    const was = before && after ? await sheets(before).catch(() => []) : [];
    return {
      type: "xlsx",
      isNew: !before,
      sheets: now.map((s) => {
        const prev = was.find((w) => w.name === s.name);
        const changed: string[] = [];
        if (before && after) {
          s.rows.forEach((row, r) =>
            row.forEach((cell, c) => {
              if ((prev?.rows[r]?.[c] ?? "") !== cell) changed.push(`${colName(c + 1)}${r + 1}`);
            }),
          );
        }
        return { ...s, changed };
      }),
    };
  } catch (err) {
    return { type: "unsupported", reason: tr("No se pudo leer el archivo ({v1}). Abrilo con su aplicación.", { v1: err instanceof Error ? err.message : String(err) }) };
  }
}
