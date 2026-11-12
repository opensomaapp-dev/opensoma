import PostalMime from "postal-mime";
import { reviewRaw } from "@/lib/fs/revision-fs";
import { tr } from "@/i18n/text";

/** Un mail (.eml) de la entrega, como se lee en un programa de correo; con qué párrafos del cuerpo cambiaron. */
export type EmailView =
  | {
      type: "email";
      from: string;
      to: string[];
      cc: string[];
      subject: string;
      date: string | null;
      paragraphs: { text: string; changed: boolean }[];
      attachments: { filename: string; mimeType: string; size: number }[];
      isNew: boolean;
    }
  | { type: "unsupported"; reason: string };

type Address = { name?: string; address?: string; group?: Address[] };
const fmt = (a?: Address | null): string[] =>
  !a ? [] : a.group ? a.group.flatMap(fmt) : [a.name && a.address ? `${a.name} <${a.address}>` : (a.address ?? a.name ?? "")].filter(Boolean);

const htmlToText = (html: string) =>
  html
    .replace(/<\s*(script|style)[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|div|li|tr|h[1-6])\s*>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"');

async function parse(buf: Buffer) {
  const email = await PostalMime.parse(buf);
  const body = (email.text ?? (email.html ? htmlToText(email.html) : "")).replace(/\r\n/g, "\n");
  const paragraphs = body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return {
    from: fmt(email.from as Address).join(", "),
    to: (email.to ?? []).flatMap((a) => fmt(a as Address)),
    cc: (email.cc ?? []).flatMap((a) => fmt(a as Address)),
    subject: email.subject ?? tr("(sin asunto)"),
    date: email.date ?? null,
    paragraphs,
    attachments: (email.attachments ?? []).map((a) => ({
      filename: a.filename ?? "(adjunto)",
      mimeType: a.mimeType ?? "",
      size: typeof a.content === "string" ? a.content.length : (a.content as ArrayBuffer)?.byteLength ?? 0,
    })),
  };
}

export async function emailView(id: string, file: string): Promise<EmailView> {
  if (!/\.eml$/i.test(file)) return { type: "unsupported", reason: tr("Los mails de Outlook (.msg) todavía no se pueden ver acá: abrilo con su aplicación.") };
  const after = reviewRaw(id, file, "after") as Buffer | null;
  const before = reviewRaw(id, file, "before") as Buffer | null;
  const current = after ?? before;
  if (!current) return { type: "unsupported", reason: tr("El archivo no existe") };
  try {
    const now = await parse(current);
    const was = before && after ? await parse(before).catch(() => null) : null;
    const left = new Map<string, number>();
    for (const p of was?.paragraphs ?? []) left.set(p, (left.get(p) ?? 0) + 1);
    const paragraphs = now.paragraphs.map((text) => {
      const n = left.get(text) ?? 0;
      if (n) left.set(text, n - 1);
      return { text, changed: Boolean(was) && !n };
    });
    return { type: "email", ...now, paragraphs, isNew: !before };
  } catch (err) {
    return { type: "unsupported", reason: tr("No se pudo leer el mail ({v1}). Abrilo con su aplicación.", { v1: err instanceof Error ? err.message : String(err) }) };
  }
}
