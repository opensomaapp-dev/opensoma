/** Colores para lo que escribe el ejecutor interno en los registros (cli.log); sin colores con NO_COLOR. */

const enabled = process.stdout.isTTY && !process.env.NO_COLOR;

function wrap(code, text) {
  if (!enabled) return text;
  return `\x1b[${code}m${text}\x1b[0m`;
}

export const c = {
  bold: (t) => wrap("1", t),
  dim: (t) => wrap("2", t),
  cyan: (t) => wrap("36", t),
  green: (t) => wrap("32", t),
  yellow: (t) => wrap("33", t),
  red: (t) => wrap("31", t),
  magenta: (t) => wrap("35", t),
};
