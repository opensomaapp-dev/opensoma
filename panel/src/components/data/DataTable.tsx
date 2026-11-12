"use client";

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type OnChangeFn,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table";
import { cn } from "@/lib/utils";
import { Pager, usePaged } from "@/components/ui/pager";
import { tr } from "@/i18n/text";

export type DataTableMeta = {
  className?: string;
  headerClassName?: string;
};

type DataTableProps<T> = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: ColumnDef<T, any>[];
  data: T[];
  sorting?: SortingState;
  onSortingChange?: OnChangeFn<SortingState>;
  rowSelection?: RowSelectionState;
  onRowSelectionChange?: OnChangeFn<RowSelectionState>;
  getRowId?: (row: T) => string;
  onRowClick?: (row: T) => void;
  focusedRowId?: string | null;
  empty?: React.ReactNode;
  className?: string;
  /** fixed = 36/44px; auto = alto según contenido (listas con subtítulo) */
  rowSize?: "fixed" | "auto";
  /** Filas por página (paginador abajo; no aparece si entra todo). */
  pageSize?: number;
};

/**
 * TanStack Table headless + estilos del panel.
 * Checkbox / id mono / menú ⋯ los define la pantalla con columnas.
 */
export function DataTable<T>({
  columns,
  data,
  sorting,
  onSortingChange,
  rowSelection,
  onRowSelectionChange,
  getRowId,
  onRowClick,
  focusedRowId,
  empty,
  className,
  rowSize = "fixed",
  pageSize = 20,
}: DataTableProps<T>) {
  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      rowSelection,
    },
    onSortingChange,
    onRowSelectionChange,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    enableRowSelection: true,
    getRowId,
  });

  // Paginado (para que la pantalla no se haga gigante): la fila elegida con el teclado queda siempre a la vista
  const allRows = table.getRowModel().rows;
  const { rows, pager } = usePaged(allRows, pageSize, focusedRowId ? allRows.findIndex((r) => r.id === focusedRowId) : -1);

  if (data.length === 0 && empty) {
    return <>{empty}</>;
  }

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="w-full table-fixed border-collapse text-left text-ui">
        <thead className="sticky top-0 z-10 bg-surface-sunk">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id} className="border-b border-line">
              {hg.headers.map((header) => {
                const canSort = header.column.getCanSort();
                const sorted = header.column.getIsSorted();
                const meta = header.column.columnDef.meta as
                  | DataTableMeta
                  | undefined;
                return (
                  <th
                    key={header.id}
                    scope="col"
                    aria-sort={
                      sorted === "asc"
                        ? "ascending"
                        : sorted === "desc"
                          ? "descending"
                          : canSort
                            ? "none"
                            : undefined
                    }
                    style={
                      header.column.columnDef.size
                        ? { width: header.column.columnDef.size }
                        : undefined
                    }
                    className={cn(
                      "h-9 px-3 text-left text-ui font-medium text-ink-muted first:pl-4 last:pr-4",
                      canSort && "cursor-pointer select-none hover:text-ink",
                      meta?.headerClassName ?? meta?.className,
                    )}
                    onClick={
                      canSort ? header.column.getToggleSortingHandler() : undefined
                    }
                  >
                    {header.isPlaceholder
                      ? null
                      : flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )}
                    {sorted === "asc" ? " ↑" : sorted === "desc" ? " ↓" : null}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {rows.map((row) => {
            const id = row.id;
            const selected = row.getIsSelected();
            const focused = focusedRowId === id;
            return (
              <tr
                key={id}
                data-row-id={id}
                tabIndex={0}
                className={cn(
                  "group border-b border-line transition-opacity duration-100",
                  rowSize === "fixed"
                    ? "h-[var(--row-height)]"
                    : "min-h-[var(--row-height)]",
                  selected ? "bg-accent-tint" : "hover:bg-surface-hover",
                  focused &&
                    "outline outline-2 outline-offset-[-2px] outline-accent",
                )}
                onClick={() => onRowClick?.(row.original)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    onRowClick?.(row.original);
                  }
                }}
              >
                {row.getVisibleCells().map((cell) => {
                  const meta = cell.column.columnDef.meta as
                    | DataTableMeta
                    | undefined;
                  return (
                    <td
                      key={cell.id}
                      className={cn(
                        "px-3 align-middle text-ink first:pl-4 last:pr-4",
                        rowSize === "auto" && "py-2",
                        meta?.className,
                      )}
                      onClick={
                        cell.column.id === "select" ||
                        cell.column.id === "actions"
                          ? (e) => e.stopPropagation()
                          : undefined
                      }
                    >
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    <Pager {...pager} label={tr("Páginas de la tabla")} className="border-t border-line px-4 py-2" />
    </div>
  );
}
