"use client";

import { getIcon } from "material-file-icons";

/** Ícono del tipo de archivo (el mismo estilo que los editores: Java, YAML, Word, Excel, PDF, Docker…). */
export function FileIcon({ name, size = 16, className }: { name: string; size?: number; className?: string }) {
  const icon = getIcon(name.split("/").pop() ?? name);
  return (
    <span
      aria-hidden
      className={className}
      style={{ display: "inline-flex", width: size, height: size, flexShrink: 0 }}
      // SVG propio de la librería (no viene del usuario)
      dangerouslySetInnerHTML={{ __html: icon.svg }}
    />
  );
}
