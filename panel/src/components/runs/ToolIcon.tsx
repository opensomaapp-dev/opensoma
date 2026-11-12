/* eslint-disable @next/next/no-img-element -- íconos SVG chicos y fijos: next/image no aporta nada */
import { cn } from "@/lib/utils";
import { toolInfo } from "@/lib/tools";
import type { Tool } from "@/types/run";
import { tr } from "@/i18n/text";

/**
 * Logo oficial de cada herramienta (public/tools, ver README ahí con las fuentes).
 * Cursor y OpenCode tienen versión para tema claro y oscuro; Claude es la misma en los dos.
 */
/** Herramientas del catálogo que tienen su logo en public/tools/<id>.svg (las demás: sus letras). */
const CATALOG_LOGOS = [
  "gemini", "antigravity", "qwen", "junie", "mistral-vibe", "rovodev", "mimo", "codebuddy", "amp", "cline", "goose",
  "kilocode", "kimi", "grok", "hermes", "devin", "command-code", "zcode", "deepseek", "qoder",
];

const LOGOS: Record<string, { light: string; dark: string; label: string; invertDark?: boolean }> = {
  "claude-code": { light: "/tools/claude.svg", dark: "/tools/claude.svg", label: tr("Claude Code") },
  cursor: { light: "/tools/cursor-light.svg", dark: "/tools/cursor-dark.svg", label: tr("Cursor") },
  opencode: { light: "/tools/opencode-light.svg", dark: "/tools/opencode-dark.svg", label: "OpenCode" },
  kiro: { light: "/tools/kiro.svg", dark: "/tools/kiro.svg", label: tr("Kiro") },
  codex: { light: "/tools/codex.svg", dark: "/tools/codex.svg", label: tr("Codex") },
  copilot: { light: "/tools/copilot-light.svg", dark: "/tools/copilot-dark.svg", label: tr("GitHub Copilot") },
  ollama: { light: "/tools/ollama.png", dark: "/tools/ollama.png", label: tr("Ollama"), invertDark: true },
  // Las del catálogo con logo en public/tools/<id>.svg (LobeHub y Simple Icons: ver el README de esa carpeta)
  ...Object.fromEntries(
    CATALOG_LOGOS.map((id) => [id, { light: `/tools/${id}.svg`, dark: `/tools/${id}.svg`, label: toolInfo(id)?.name ?? id }]),
  ),
};

export function ToolIcon({ tool, size = 14, className }: { tool: Tool; size?: number; className?: string }) {
  const logo = LOGOS[tool];
  if (!logo) {
    // Del catálogo sin logo propio: sus letras sobre el color de la marca
    const info = toolInfo(tool);
    if (!info) return null;
    return (
      <span
        aria-hidden
        className={cn("inline-grid shrink-0 place-items-center rounded-[3px] font-bold leading-none text-white", className)}
        style={{ width: size, height: size, background: info.color, fontSize: Math.max(6, Math.round(size * (info.mark.length > 1 ? 0.45 : 0.6))) }}
      >
        {info.mark}
      </span>
    );
  }
  const common = { width: size, height: size, "aria-hidden": true, draggable: false } as const;
  if (logo.light === logo.dark) {
    return <img alt="" {...common} src={logo.light} className={cn("shrink-0 object-contain", logo.invertDark && "dark:invert", className)} />;
  }
  return (
    <>
      <img alt="" {...common} src={logo.light} className={cn("shrink-0 object-contain dark:hidden", className)} />
      <img alt="" {...common} src={logo.dark} className={cn("hidden shrink-0 object-contain dark:block", className)} />
    </>
  );
}
