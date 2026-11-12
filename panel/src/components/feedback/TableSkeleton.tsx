import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

type TableSkeletonProps = {
  rows?: number;
  columns?: number;
  className?: string;
};

/** Skeleton con alto real de fila (--row-height). Nunca spinner centrado. */
export function TableSkeleton({
  rows = 8,
  columns = 5,
  className,
}: TableSkeletonProps) {
  return (
    <div className={cn("w-full overflow-hidden", className)} aria-busy="true" aria-live="polite">
      <span className="sr-only">{tr("Cargando…")}</span>
      <div className="border-b border-line bg-surface-sunk">
        <div className="flex h-9 items-center gap-3 px-4">
          {Array.from({ length: columns }).map((_, i) => (
            <div
              key={i}
              className={cn(
                "h-3 rounded-sm bg-line",
                i === 0 ? "w-8" : i === 1 ? "w-24" : "w-20 flex-1 max-w-[120px]",
              )}
            />
          ))}
        </div>
      </div>
      <div>
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={r}
            className="flex items-center gap-3 border-b border-line px-4"
            style={{ height: "var(--row-height)" }}
          >
            {Array.from({ length: columns }).map((_, c) => (
              <div
                key={c}
                className={cn(
                  "h-3 rounded-sm bg-surface-sunk",
                  c === 0 ? "w-4" : c === 1 ? "w-28" : "w-24 flex-1 max-w-[140px]",
                )}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
