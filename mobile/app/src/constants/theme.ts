import { TOOL_CATALOG } from './tool-catalog';

/**
 * Diseño de opensoma en el celular: oscuro siempre ("medianoche"), con la marca violeta, acentos cian y magenta,
 * superficies de vidrio (translúcidas con un borde fino) y degradados que dan profundidad.
 */

export const C = {
  // Fondo y superficies
  bg: '#07080d',
  bgSoft: '#0c0e16',
  glass: 'rgba(255,255,255,0.045)',
  glassStrong: 'rgba(255,255,255,0.08)',
  glassBorder: 'rgba(255,255,255,0.09)',
  glassBorderStrong: 'rgba(255,255,255,0.16)',
  // Texto
  ink: '#f4f5fb',
  muted: '#a3a8bf',
  faint: '#6b7088',
  // Marca y acentos
  brand: '#7c6cff',
  brandSoft: 'rgba(124,108,255,0.16)',
  cyan: '#22d3ee',
  cyanSoft: 'rgba(34,211,238,0.14)',
  magenta: '#f472b6',
  // Estados
  ok: '#34d399',
  okSoft: 'rgba(52,211,153,0.14)',
  warn: '#fbbf24',
  warnSoft: 'rgba(251,191,36,0.14)',
  danger: '#fb7185',
  dangerSoft: 'rgba(251,113,133,0.14)',
  neutralSoft: 'rgba(255,255,255,0.07)',
} as const;

/** Degradados (siempre de arriba-izquierda a abajo-derecha). */
export const G = {
  brand: ['#8b7bff', '#5b5bd6'] as const,
  aurora: ['#7c6cff', '#22d3ee'] as const,
  sunset: ['#f472b6', '#fb923c'] as const,
  attention: ['#fbbf24', '#f472b6'] as const,
  ok: ['#34d399', '#22d3ee'] as const,
  danger: ['#fb7185', '#f472b6'] as const,
  card: ['rgba(255,255,255,0.07)', 'rgba(255,255,255,0.02)'] as const,
};

export const Space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const Radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

/** Cada herramienta con su color, para reconocerla de un vistazo (avatar del chat, insignias). */
export const TOOLS: Record<string, { name: string; short: string; icon: string; colors: readonly [string, string] }> = {
  'claude-code': { name: 'Claude Code', short: 'Claude', icon: 'sparkles', colors: ['#e8956f', '#c2603a'] },
  codex: { name: 'Codex', short: 'Codex', icon: 'code-slash', colors: ['#3ee6b0', '#0f8f6b'] },
  cursor: { name: 'Cursor', short: 'Cursor', icon: 'navigate', colors: ['#c5cce0', '#5a6582'] },
  opencode: { name: 'OpenCode', short: 'OpenCode', icon: 'terminal', colors: ['#ffd27a', '#e08a2b'] },
  kiro: { name: 'Kiro', short: 'Kiro', icon: 'flash', colors: ['#b48cff', '#7b3fe4'] },
  copilot: { name: 'GitHub Copilot', short: 'Copilot', icon: 'logo-github', colors: ['#8fb4ff', '#5465ff'] },
  ollama: { name: 'Ollama', short: 'Ollama', icon: 'cube', colors: ['#bfe3b4', '#4f8f45'] },
};
/**
 * Cualquier herramienta: las de arriba con su diseño propio; las demás del catálogo del motor (tool-catalog.ts,
 * generado) con su nombre y el color de su marca.
 */
export const toolInfo = (id: string | null | undefined) => {
  const own = TOOLS[id ?? ''];
  if (own) return own;
  const cat = TOOL_CATALOG[id ?? ''];
  if (cat) return { name: cat.name, short: cat.name, icon: 'hardware-chip', colors: [cat.color, cat.color] as const };
  return { name: id ?? '?', short: id ?? '?', icon: 'hardware-chip', colors: G.brand };
};
