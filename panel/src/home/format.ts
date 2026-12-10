import { intlLocale, textLocale, tr } from "@/i18n/text";

/** Números, tiempos y fechas del inicio, en el idioma de opensoma. */
export const compact = (n: number) =>
  new Intl.NumberFormat(intlLocale(), {
    notation: "compact",
    maximumFractionDigits: n < 1e4 ? 0 : 1,
  }).format(n);
export const whole = (n: number) => new Intl.NumberFormat(intlLocale()).format(Math.round(n));
export const decimal = (n: number) => new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 }).format(n);
export const amount = (a: number) => (a < 10 ? new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 2 }).format(a) : whole(a));
export const percent = (v: number | null) => (v === null ? "—" : `${v < 10 && v > 0 ? new Intl.NumberFormat(intlLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v) : Math.round(v)}%`);
// Solo textos: `Intl.ListFormat` tira un error con cualquier otra cosa, y lo que llega de otra PC no se controla acá
export const listText = (xs: unknown[]) => new Intl.ListFormat(textLocale(), { type: "conjunction" }).format(xs.filter((x): x is string => typeof x === "string" && x !== ""));

export const duration = (ms: number) => {
  const m = Math.round(ms / 60000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
/** Tiempo corto para promedios: «45 s», «3 min 20 s». */
export const shortDuration = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""}` : duration(ms);
};
export const relative = (iso?: string) => {
  if (!iso) return "";
  const s = (Date.parse(iso) - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(textLocale(), { numeric: "auto" });
  for (const [u, seg] of [
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ] as const)
    if (Math.abs(s) >= seg) return rtf.format(Math.round(s / seg), u);
  return tr("recién");
};
/** Día corto: 24/10 en castellano, 10/24 en inglés. */
export const shortDay = (d: string) => (textLocale() === "en" ? `${d.slice(5, 7)}/${d.slice(8)}` : `${d.slice(8)}/${d.slice(5, 7)}`);
export const clock = (ms: number) =>
  new Date(ms).toLocaleString(intlLocale(), {
    weekday: "short",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  });
/** Créditos de varias unidades: «42 créditos de Kiro · 21 solicitudes premium». */
export const creditText = (cred: Record<string, number>) =>
  Object.entries(cred)
    .map(([u, a]) => `${amount(a)} ${u.split(" (")[0]}`)
    .join(" · ");
