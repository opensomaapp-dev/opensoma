"use client";

import { useEffect, useState } from "react";

/** Un pedazo de una línea con su color en el tema claro y en el oscuro (variables --shiki-light / --shiki-dark). */
export type HlToken = { content: string; style: Record<string, string> };

/** Lenguaje de Shiki según el nombre del archivo (los mismos coloreadores que VS Code). */
export function langOf(path: string): string | null {
  const name = (path.split("/").pop() ?? path).toLowerCase();
  if (name === "dockerfile" || name.endsWith(".dockerfile")) return "docker";
  if (name === "makefile") return "make";
  const ext = name.includes(".") ? name.split(".").pop()! : "";
  const map: Record<string, string> = {
    java: "java",
    kt: "kotlin",
    kts: "kotlin",
    ts: "typescript",
    tsx: "tsx",
    js: "javascript",
    jsx: "jsx",
    mjs: "javascript",
    cjs: "javascript",
    json: "json",
    yml: "yaml",
    yaml: "yaml",
    xml: "xml",
    html: "html",
    htm: "html",
    css: "css",
    scss: "scss",
    sql: "sql",
    sh: "shellscript",
    bash: "shellscript",
    ps1: "powershell",
    bat: "bat",
    cmd: "bat",
    py: "python",
    go: "go",
    rs: "rust",
    cs: "csharp",
    php: "php",
    rb: "ruby",
    swift: "swift",
    c: "c",
    h: "c",
    cc: "cpp",
    cpp: "cpp",
    hpp: "cpp",
    gradle: "groovy",
    groovy: "groovy",
    properties: "properties",
    toml: "toml",
    ini: "ini",
    cfg: "ini",
    tf: "hcl",
    md: "markdown",
    markdown: "markdown",
    vue: "vue",
    svelte: "svelte",
    graphql: "graphql",
    proto: "proto",
  };
  return map[ext] ?? null;
}

const MAX_CHARS = 400_000;

/**
 * Colorea un texto con Shiki (temas GitHub claro y oscuro, como en VS Code). Devuelve las líneas con sus pedazos
 * coloreados, o null mientras carga, si el lenguaje no se conoce o el archivo es muy grande (se muestra sin color).
 */
export function useHighlight(text: string | null | undefined, path: string, enabled = true): HlToken[][] | null {
  // Las líneas coloreadas valen solo para el texto con el que se calcularon (al cambiar de archivo, sin color hasta tener las nuevas)
  const [result, setResult] = useState<{ text: string; lines: HlToken[][] } | null>(null);
  const lang = langOf(path);
  useEffect(() => {
    let cancelled = false;
    if (!enabled || !lang || !text || text.length > MAX_CHARS) return;
    (async () => {
      try {
        const { codeToTokens } = await import("shiki");
        const { tokens } = await codeToTokens(text.replace(/\r\n/g, "\n").replace(/\n$/, ""), {
          lang: lang as never,
          themes: { light: "github-light", dark: "github-dark" },
          defaultColor: false,
        });
        if (cancelled) return;
        setResult({ text, lines: tokens.map((line) => line.map((t) => ({ content: t.content, style: (t.htmlStyle ?? {}) as Record<string, string> }))) });
      } catch {
        /* sin color: se muestra el texto tal cual */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [text, lang, enabled]);
  return enabled && result && result.text === text ? result.lines : null;
}
