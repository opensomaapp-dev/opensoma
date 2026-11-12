"use client";

import { Button } from "@/components/ui/button";
import { tr, intlLocale } from "@/i18n/text";

type PaginationProps = {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
};

export function Pagination({ page, pageSize, total, onPageChange }: PaginationProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="flex items-center justify-between gap-3 border-t border-line bg-surface-sunk px-4 py-2">
      <p className="font-mono text-meta tabular-nums text-ink-faint">
        {from}–{to} {tr("de")} {total.toLocaleString(intlLocale())}
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          type="button"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          {tr("Anterior")}
        </Button>
        <span className="font-mono text-meta tabular-nums text-ink-muted">
          {page} / {pages}
        </span>
        <Button
          variant="secondary"
          type="button"
          size="sm"
          disabled={page >= pages}
          onClick={() => onPageChange(page + 1)}
        >
          {tr("Siguiente")}
        </Button>
      </div>
    </div>
  );
}
