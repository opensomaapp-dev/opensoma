"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  parseAsBoolean,
  parseAsInteger,
  parseAsString,
  useQueryStates,
} from "nuqs";
import {
  createColumnHelper,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table";
import { formatDistanceToNow } from "date-fns";
import {
  Download,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

import {
  BulkActionBar,
  DataTable,
  FilterBar,
  Pagination,
  type FilterChip,
} from "@/components/data";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/feedback";
import { ImportPackDialog } from "@/components/packs/ImportPackDialog";
import { PackDetailHost } from "@/components/packs/PackDetailHost";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  deletePack,
  exportPack,
  listPacks,
  type Pack,
} from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { can } from "@/lib/permissions";
import { tr, dateLocale, intlLocale } from "@/i18n/text";

const columnHelper = createColumnHelper<Pack>();
const PAGE_SIZE = 25;

function formatRelative(iso: string): string {
  return formatDistanceToNow(new Date(iso), {
    addSuffix: true,
    locale: dateLocale(),
  }).replace(/\s+/g, "\u00a0");
}

export function PacksList() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [pendingDelete, setPendingDelete] = useState<string[] | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const [query, setQuery] = useQueryStates(
    {
      q: parseAsString.withDefault(""),
      orden: parseAsString.withDefault("updated_at:desc"),
      pagina: parseAsInteger.withDefault(1),
      detalle: parseAsString,
      importar: parseAsBoolean.withDefault(false),
    },
    { history: "push", shallow: false },
  );

  const debouncedQ = useDebouncedValue(query.q, 300);

  const sorting: SortingState = useMemo(() => {
    const [id, dir] = query.orden.split(":");
    return [{ id, desc: dir !== "asc" }];
  }, [query.orden]);

  const listQuery = useQuery({
    queryKey: [
      "packs",
      { q: debouncedQ, orden: query.orden, pagina: query.pagina },
    ],
    queryFn: () =>
      listPacks({
        q: debouncedQ || undefined,
        orden: query.orden,
        pagina: query.pagina,
        por_pagina: PAGE_SIZE,
      }),
  });

  useEffect(() => {
    if (!query.importar || !can("pack:create")) return;
    setImportOpen(true);
    setQuery({ importar: false });
  }, [query.importar, setQuery]);

  const deleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      await Promise.all(ids.map((id) => deletePack(id)));
    },
    onSuccess: (_data, ids) => {
      queryClient.invalidateQueries({ queryKey: ["packs"] });
      setRowSelection({});
      setPendingDelete(null);
      if (query.detalle && ids.includes(query.detalle)) {
        setQuery({ detalle: null });
      }
      toast.success(
        ids.length === 1 ? tr("Pack eliminado") : tr("{length} packs eliminados", { length: ids.length }),
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError
          ? err.message
          : tr("No se pudo eliminar. Reintentar"),
      );
    },
  });

  const hasFilters = Boolean(query.q);
  const chips: FilterChip[] = query.q
    ? [
        {
          id: "q",
          label: `Buscar: ${query.q}`,
          onRemove: () => setQuery({ q: "", pagina: 1 }),
        },
      ]
    : [];

  const canCreate = can("pack:create");
  const canDelete = can("pack:delete");

  const columns = useMemo(
    () => [
      columnHelper.display({
        id: "select",
        size: 44,
        meta: { className: "w-11" },
        header: ({ table }) => (
          <Checkbox
            checked={table.getIsAllPageRowsSelected()}
            indeterminate={
              table.getIsSomePageRowsSelected() &&
              !table.getIsAllPageRowsSelected()
            }
            onCheckedChange={(value) =>
              table.toggleAllPageRowsSelected(!!value)
            }
            aria-label={tr("Seleccionar todas")}
            className="border-line-strong"
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            aria-label={tr("Seleccionar {name}", { name: row.original.name })}
            className="border-line-strong"
          />
        ),
        enableSorting: false,
      }),
      columnHelper.accessor("name", {
        header: tr("Pack"),
        cell: ({ row }) => (
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate font-mono text-ui font-medium tabular-nums text-ink">
              {row.original.name}
            </span>
            <span className="truncate text-meta text-ink-faint">
              {row.original.profile}
            </span>
          </div>
        ),
      }),
      columnHelper.accessor("skills", {
        header: tr("Skills"),
        size: 72,
        meta: { className: "w-20" },
        enableSorting: false,
        cell: ({ getValue }) => (
          <span className="font-mono text-meta tabular-nums text-ink-muted">
            {getValue().length}
          </span>
        ),
      }),
      columnHelper.accessor("rules", {
        header: tr("Rules"),
        size: 72,
        meta: { className: "w-20" },
        enableSorting: false,
        cell: ({ getValue }) => (
          <span className="font-mono text-meta tabular-nums text-ink-muted">
            {getValue().length}
          </span>
        ),
      }),
      columnHelper.accessor("updated_at", {
        header: tr("Actualizado"),
        size: 128,
        meta: { className: "w-32" },
        cell: ({ getValue }) => {
          const value = getValue();
          return (
            <time
              dateTime={value}
              title={new Date(value).toLocaleString(intlLocale(), { hourCycle: "h23" })}
              className="block whitespace-nowrap font-mono text-meta tabular-nums text-ink-faint"
            >
              {formatRelative(value)}
            </time>
          );
        },
      }),
      columnHelper.display({
        id: "actions",
        size: 88,
        meta: { className: "w-[88px]" },
        header: () => <span className="sr-only">{tr("Acciones")}</span>,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={tr("Exportar {name}", { name: row.original.name })}
              title={tr("Exportar")}
              onClick={async (e) => {
                e.stopPropagation();
                try {
                  await exportPack(row.original.id);
                  toast.success(tr("Pack exportado"));
                } catch (err) {
                  toast.error(
                    err instanceof ApiError
                      ? err.message
                      : tr("No se pudo exportar. Reintentar"),
                  );
                }
              }}
            >
              <Download size={16} />
            </Button>
            {canDelete ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={tr("Eliminar {name}", { name: row.original.name })}
                title={tr("Eliminar")}
                className="text-ink-muted hover:text-danger"
                onClick={(e) => {
                  e.stopPropagation();
                  setPendingDelete([row.original.id]);
                }}
              >
                <Trash2 size={16} />
              </Button>
            ) : null}
          </div>
        ),
        enableSorting: false,
      }),
    ],
    [canDelete],
  );

  const selectedIds = Object.keys(rowSelection).filter((id) => rowSelection[id]);
  const showTable =
    listQuery.isSuccess && (listQuery.data?.items.length ?? 0) > 0;

  return (
    <div className="flex h-full min-h-0 bg-canvas">
      <div className="flex min-w-0 flex-1 flex-col p-3">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-panel">
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-sunk px-4 py-2">
            <Input
              id="packs-search"
              type="search"
              value={query.q}
              onChange={(e) => setQuery({ q: e.target.value, pagina: 1 })}
              placeholder="java, training-java"
              className="max-w-xs"
              aria-label={tr("Buscar packs")}
              aria-keyshortcuts="/"
            />
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {canCreate ? (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setImportOpen(true)}
                  >
                    <Upload size={14} />
                    {tr("Importar pack")}
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    nativeButton={false}
                    render={<Link href="/packs/new" />}
                  >
                    <Plus size={14} />
                    {tr("Crear pack")}
                  </Button>
                </>
              ) : null}
            </div>
          </div>

          <FilterBar
            chips={chips}
            resultCount={listQuery.data?.total}
            resultLabel="packs"
            onClearAll={
              hasFilters ? () => setQuery({ q: "", pagina: 1 }) : undefined
            }
          />

          <BulkActionBar count={selectedIds.length}>
            {canDelete ? (
              <Button
                variant="danger"
                type="button"
                size="sm"
                onClick={() => setPendingDelete(selectedIds)}
              >
                {tr("Eliminar selección")}
              </Button>
            ) : null}
          </BulkActionBar>

          {listQuery.isLoading ? <TableSkeleton columns={6} rows={8} /> : null}

          {listQuery.isError ? (
            <ErrorState
              description={tr("No se pudo cargar la lista de packs. Reintentar")}
              onRetry={() => listQuery.refetch()}
            />
          ) : null}

          {listQuery.isSuccess && listQuery.data.total === 0 && !hasFilters ? (
            <EmptyState
              title={tr("Todavía no hay packs")}
              description={tr("Creá un pack portable en packs/<nombre>/ o importá un .zip.")}
              actionLabel={canCreate ? tr("Crear pack") : undefined}
              onAction={
                canCreate ? () => router.push("/packs/new") : undefined
              }
              secondaryActionLabel={canCreate ? tr("Importar pack") : undefined}
              onSecondaryAction={
                canCreate ? () => setImportOpen(true) : undefined
              }
            />
          ) : null}

          {listQuery.isSuccess && listQuery.data.total === 0 && hasFilters ? (
            <EmptyState
              title={tr("Ningún resultado con estos filtros")}
              description={tr("Probá limpiar la búsqueda.")}
              actionLabel={tr("Limpiar filtros")}
              onAction={() => setQuery({ q: "", pagina: 1 })}
            />
          ) : null}

          {showTable ? (
            <>
              <DataTable
                columns={columns}
                data={listQuery.data!.items}
                sorting={sorting}
                onSortingChange={(updater) => {
                  const next =
                    typeof updater === "function" ? updater(sorting) : updater;
                  if (!next[0]) {
                    setQuery({ orden: "updated_at:desc" });
                    return;
                  }
                  setQuery({
                    orden: `${next[0].id}:${next[0].desc ? "desc" : "asc"}`,
                    pagina: 1,
                  });
                }}
                rowSelection={rowSelection}
                onRowSelectionChange={setRowSelection}
                getRowId={(row) => row.id}
                onRowClick={(row) => router.push(`/packs/${row.id}`)}
              />
              <Pagination
                page={listQuery.data!.pagina}
                pageSize={listQuery.data!.por_pagina}
                total={listQuery.data!.total}
                onPageChange={(pagina) => setQuery({ pagina })}
              />
            </>
          ) : null}
        </div>
      </div>

      <PackDetailHost
        packId={query.detalle}
        onClose={() => setQuery({ detalle: null })}
      />

      <Dialog
        open={!!pendingDelete}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <DialogContent className="max-w-md border border-line bg-popover shadow-float sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-medium text-ink">
              {tr("Eliminar")}{" "}
              {pendingDelete?.length === 1
                ? tr("pack")
                : tr("{v1} packs", { v1: pendingDelete?.length ?? 0 })}
            </DialogTitle>
            <DialogDescription className="text-ui text-ink-muted">
              {tr("No se puede borrar la biblioteca del proyecto (.opensoma/library) desde opensoma.")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 border-line bg-popover sm:justify-start">
            <Button
              variant="danger"
              type="button"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (pendingDelete) deleteMutation.mutate(pendingDelete);
              }}
            >
              {pendingDelete?.length === 1
                ? tr("Eliminar pack")
                : tr("Eliminar {v1} packs", { v1: pendingDelete?.length ?? 0 })}
            </Button>
            <Button
              variant="ghost"
              type="button"
              onClick={() => setPendingDelete(null)}
            >
              {tr("Cancelar")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ImportPackDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={(pack) => router.push(`/packs/${pack.id}`)}
      />
    </div>
  );
}
