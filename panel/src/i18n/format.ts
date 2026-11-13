/**
 * Arma un texto con variables y plurales ICU: `"{n} en esta PC"`, `"{n, plural, one {# sesión} other {# sesiones}}"`
 * (también `=0 {…}`). Es el mismo formato que usa opensoma (desktop/ui/i18n.js). Una variable que no vino queda como
 * está ({x}), así se nota.
 */

/** Espacios juntos y en los bordes no cuentan: el texto de JSX viene con saltos de línea y sangría. */
export const normalize = (s: string) => String(s).replace(/\s+/g, " ").trim();

function closing(s: string, from: number) {
  let depth = 0;
  for (let i = from; i < s.length; i++) {
    if (s[i] === "{") depth++;
    else if (s[i] === "}" && --depth === 0) return i;
  }
  return -1;
}

function options(s: string) {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < s.length) {
    const m = /^\s*(=?\w+)\s*\{/.exec(s.slice(i));
    if (!m) break;
    const open = i + m[0].length - 1;
    const close = closing(s, open);
    if (close < 0) break;
    out[m[1]] = s.slice(open + 1, close);
    i = close + 1;
  }
  return out;
}

export function format(msg: string, vars: Record<string, unknown> = {}, locale = "es"): string {
  let out = "";
  for (let i = 0; i < msg.length; i++) {
    if (msg[i] !== "{") {
      out += msg[i];
      continue;
    }
    const close = closing(msg, i);
    if (close < 0) return out + msg.slice(i);
    const inner = msg.slice(i + 1, close);
    const plural = /^\s*(\w+)\s*,\s*plural\s*,([\s\S]*)$/.exec(inner);
    if (plural) {
      const n = Number(vars[plural[1]]);
      const opts = options(plural[2]);
      const branch = opts[`=${n}`] ?? opts[new Intl.PluralRules(locale).select(n)] ?? opts.other ?? "";
      out += format(branch.replace(/#/g, String(vars[plural[1]])), vars, locale);
    } else {
      const name = inner.trim();
      out += name in vars ? String(vars[name]) : `{${inner}}`;
    }
    i = close;
  }
  return out;
}
