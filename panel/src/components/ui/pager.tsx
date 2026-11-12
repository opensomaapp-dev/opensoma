"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { tr, intlLocale } from "@/i18n/text";

const full = (n: number) => new Intl.NumberFormat(intlLocale()).format(n);

/**
 * Paginador de una lista: «26–50 de 312», anterior / siguiente y los números cercanos (primera, última y las vecinas de
 * la actual; los huecos con «…»). No se muestra si entra todo en una página.
 */
export function Pager({
  page,
  pages,
  size,
  total,
  busy = false,
  label = tr("Páginas"),
  onPage,
  className,
}: {
  page: number;
  pages: number;
  size: number;
  total: number;
  busy?: boolean;
  label?: string;
  onPage: (p: number) => void;
  className?: string;
}) {
  if (pages <= 1) return null;
  const near = [...new Set([1, page - 1, page, page + 1, pages])].filter((p) => p >= 1 && p <= pages).sort((a, b) => a - b);
  const items: (number | "gap")[] = [];
  near.forEach((p, i) => {
    if (i && p - near[i - 1] > 1) items.push("gap");
    items.push(p);
  });
  const btn = "inline-flex h-7 min-w-7 items-center justify-center rounded px-2 text-meta tabular-nums disabled:opacity-40";
  return (
    <nav className={cn("flex flex-wrap items-center gap-1", className)} aria-label={label}>
      <span className={cn("mr-auto text-meta tabular-nums text-ink-faint", busy && "opacity-60")}>
        {full((page - 1) * size + 1)}–{full(Math.min(page * size, total))} {tr("de")} {full(total)}
      </span>
      <button type="button" className={cn(btn, "text-ink-muted hover:bg-surface-hover")} disabled={page === 1} onClick={() => onPage(page - 1)} aria-label={tr("Página anterior")}>
        <ChevronLeft size={14} aria-hidden />
      </button>
      {items.map((p, i) =>
        p === "gap" ? (
          <span key={`g${i}`} className="px-1 text-meta text-ink-faint">
            …
          </span>
        ) : (
          <button
            key={p}
            type="button"
            onClick={() => onPage(p)}
            aria-current={p === page ? "page" : undefined}
            className={cn(btn, p === page ? "bg-accent text-accent-foreground" : "text-ink-muted hover:bg-surface-hover")}
          >
            {p}
          </button>
        ),
      )}
      <button type="button" className={cn(btn, "text-ink-muted hover:bg-surface-hover")} disabled={page === pages} onClick={() => onPage(page + 1)} aria-label={tr("Página siguiente")}>
        <ChevronRight size={14} aria-hidden />
      </button>
    </nav>
  );
}

/**
 * Paginado en el navegador de una lista que ya llegó entera (para que la pantalla no se haga gigante): las filas de
 * la página y las props del `Pager`. Vuelve a la primera página cuando cambia la cantidad (otro período o filtro), no
 * cuando solo se refrescan los números (una sesión que está trabajando), así no te saca de la página que mirás.
 * `follow`: índice de una fila que tiene que quedar a la vista (ej. la elegida con el teclado): al cambiar, pasa a su
 * página.
 */
export function usePaged<T>(items: T[], size: number, follow = -1) {
  const [state, setState] = useState({ count: items.length, page: 1, follow });
  let page = state.count === items.length ? state.page : 1;
  if (follow !== state.follow && follow >= 0) page = Math.floor(follow / size) + 1;
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(page, pages);
  return {
    rows: items.slice((current - 1) * size, current * size),
    pager: { page: current, pages, size, total: items.length, onPage: (p: number) => setState({ count: items.length, page: p, follow }) },
  };
}
