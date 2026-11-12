import { cn } from "@/lib/utils";

/**
 * Markdown simple y legible (títulos, listas, tablas, citas, bloques de código, datos del encabezado, negrita), sin
 * dependencias: para textos que escriben las personas o los agentes (el pedido, la propuesta, los archivos que entrega).
 */
export function Markdown({ text, className }: { text: string; className?: string }) {
  const inline = (s: string) =>
    s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? (
        <strong key={i} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      ) : part.startsWith("`") && part.endsWith("`") ? (
        <code key={i} className="rounded bg-surface-sunk px-1 font-mono text-[12px]">
          {part.slice(1, -1)}
        </code>
      ) : (
        part
      ),
    );
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  let para: string[] = [];
  let table: string[][] = [];
  let quote: string[] = [];
  let code: string[] | null = null;
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  const flush = () => {
    if (list.length) out.push(<ul key={`l${out.length}`} className="ml-5 list-disc space-y-0.5">{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>);
    if (para.length) out.push(<p key={`p${out.length}`}>{inline(para.join(" "))}</p>);
    if (quote.length) {
      out.push(
        <blockquote key={`q${out.length}`} className="border-l-2 border-line-strong pl-3 italic text-ink-muted">
          {inline(quote.join(" "))}
        </blockquote>,
      );
    }
    if (table.length) {
      const [head, ...rows] = table;
      out.push(
        <div key={`t${out.length}`} className="overflow-x-auto">
          <table className="w-full border-collapse text-meta">
            <thead>
              <tr>
                {head.map((c, i) => (
                  <th key={i} className="border-b border-line-strong px-2 py-1 text-left font-semibold text-ink">
                    {inline(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="align-top">
                  {r.map((c, j) => (
                    <td key={j} className="border-b border-line px-2 py-1">
                      {inline(c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    }
    list = [];
    para = [];
    table = [];
    quote = [];
  };

  let source = text.replace(/\r\n/g, "\n");
  // Datos del encabezado (--- clave: valor ---): una tarjeta, no texto suelto
  const fm = source.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm) {
    const pairs: [string, string][] = [];
    for (const l of fm[1].split("\n")) {
      const m = l.match(/^([\w.-]+):\s*(.*)$/);
      if (m) pairs.push([m[1], m[2]]);
      else if (pairs.length && l.trim()) pairs[pairs.length - 1][1] += ` ${l.trim()}`;
    }
    out.push(
      <dl key="fm" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 rounded border border-line bg-surface-sunk px-3 py-2 text-meta">
        {pairs.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="font-medium text-ink-faint">{k}</dt>
            <dd className="min-w-0 break-words text-ink-muted">{v}</dd>
          </div>
        ))}
      </dl>,
    );
    source = source.slice(fm[0].length);
  }

  for (const raw of source.split("\n")) {
    const line = raw.trimEnd();
    // Bloque de código: tal cual, en monoespaciado
    if (/^\s*```/.test(line)) {
      if (code === null) {
        flush();
        code = [];
      } else {
        out.push(
          <pre key={`c${out.length}`} className="overflow-x-auto rounded bg-surface-sunk p-3 font-mono text-[12px] leading-5 text-ink">
            {code.join("\n")}
          </pre>,
        );
        code = null;
      }
      continue;
    }
    if (code !== null) {
      code.push(raw);
      continue;
    }
    // Cita: > texto
    const q = line.match(/^\s*>\s?(.*)$/);
    if (q) {
      if (list.length || para.length || table.length) flush();
      quote.push(q[1]);
      continue;
    }
    if (quote.length) flush();
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      flush();
      out.push(<hr key={`r${out.length}`} className="my-1 border-line" />);
      continue;
    }
    // Tabla: filas | a | b | (la línea |---|---| solo separa el encabezado)
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (list.length || para.length) flush();
      if (!/^\s*\|[\s:|-]+\|\s*$/.test(line)) table.push(cells(line));
      continue;
    }
    if (table.length) flush();
    const li = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)$/);
    if (li) {
      if (para.length) flush();
      list.push(li[1]);
      continue;
    }
    // Continuación de un ítem de lista (renglón con sangría)
    if (list.length && /^\s{2,}\S/.test(line)) {
      list[list.length - 1] += ` ${line.trim()}`;
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      flush();
      out.push(<p key={out.length} className={cn("font-semibold text-ink", h[1].length <= 2 ? "mt-3 text-[15px]" : "mt-2 text-ui")}>{inline(h[2])}</p>);
    } else if (line.trim()) {
      if (list.length) flush();
      para.push(line.trim());
    } else flush();
  }
  if (code !== null) {
    out.push(
      <pre key="c-end" className="overflow-x-auto rounded bg-surface-sunk p-3 font-mono text-[12px] leading-5 text-ink">
        {(code as string[]).join("\n")}
      </pre>,
    );
  }
  flush();
  return <div className={cn("flex flex-col gap-1.5 text-ui leading-6 text-ink-muted", className)}>{out}</div>;
}
