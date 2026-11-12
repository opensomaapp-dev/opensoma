import { Fragment, type ReactNode } from "react";

/**
 * Markdown simple para leer especificaciones: títulos, listas, tablas, código y **negrita** / `código`.
 * Arma elementos de React (nada de HTML crudo).
 */
export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("```")) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith("```"); i++) code.push(lines[i]);
      i++;
      out.push(
        <pre key={out.length} className="my-2 overflow-x-auto rounded border border-line bg-surface-sunk p-3 font-mono text-[12px] text-ink">
          {code.join("\n")}
        </pre>,
      );
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      const size = ["text-[20px]", "text-[17px]", "text-[15px]", "text-[14px]", "text-[13px]", "text-[13px]"][h[1].length - 1];
      out.push(
        <p key={out.length} role="heading" aria-level={h[1].length} className={`${size} mt-4 mb-1 font-semibold text-ink first:mt-0`}>
          {inline(h[2])}
        </p>,
      );
      i++;
      continue;
    }
    if (/^\s*\|/.test(line)) {
      const rows: string[][] = [];
      for (; i < lines.length && /^\s*\|/.test(lines[i]); i++) {
        if (/^\s*\|[\s:|-]+\|\s*$/.test(lines[i])) continue; // separador
        rows.push(lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
      }
      out.push(
        <table key={out.length} className="my-2 w-full border-collapse text-ui">
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri} className="border-b border-line">
                {r.map((c, ci) => {
                  const Cell = ri === 0 ? "th" : "td";
                  return (
                    <Cell key={ci} className="px-2 py-1 text-left align-top text-ink">
                      {inline(c)}
                    </Cell>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>,
      );
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const items: string[] = [];
      for (; i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i]); i++) items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, ""));
      out.push(
        <ul key={out.length} className="my-1 list-disc pl-5 text-ui text-ink">
          {items.map((it, k) => (
            <li key={k}>{inline(it.replace(/^\[( |x)\]\s*/i, (m) => (/x/i.test(m) ? "☑ " : "☐ ")))}</li>
          ))}
        </ul>,
      );
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const para: string[] = [];
    for (; i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|\s*\||\s*([-*]|\d+\.)\s)/.test(lines[i]); i++) para.push(lines[i]);
    out.push(
      <p key={out.length} className="my-1 text-ui text-ink">
        {inline(para.join(" "))}
      </p>,
    );
  }
  return <div>{out}</div>;
}

function inline(s: string): ReactNode {
  const parts = s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, i) =>
    p.startsWith("**") && p.endsWith("**") && p.length > 4 ? (
      <strong key={i}>{p.slice(2, -2)}</strong>
    ) : p.startsWith("`") && p.endsWith("`") && p.length > 2 ? (
      <code key={i} className="rounded bg-surface-sunk px-1 font-mono text-[12px]">
        {p.slice(1, -1)}
      </code>
    ) : (
      <Fragment key={i}>{p}</Fragment>
    ),
  );
}
