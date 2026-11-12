"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { parseAsInteger, parseAsString, useQueryStates } from "nuqs";
import {
  createColumnHelper,
  type RowSelectionState,
} from "@tanstack/react-table";
import { formatDistanceToNow } from "date-fns";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  BulkActionBar,
  DataTable,
  FilterBar,
  Pagination,
  type FilterChip,
} from "@/components/data";
import { EmptyState, ErrorState, TableSkeleton } from "@/components/feedback";
import { PackSubnav } from "@/components/packs/PackSubnav";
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
  deletePackRule,
  listPackRules,
  type PackFileListItem,
} from "@/lib/api/pack-files";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { can } from "@/lib/permissions";
import { tr, dateLocale, intlLocale } from "@/i18n/text";

const columnHelper = createColumnHelper<PackFileListItem>();

type RulesListProps = {
  packId: string;
  packName: string;
};

function formatRelative(iso: string): string {
  return formatDistanceToNow(new Date(iso), {
    addSuffix: true,
    locale: dateLocale(),
  }).replace(/\s+/g, "\u00a0");
}

const PAGE_SIZE = 25;

export function RulesList({ packId, packName }: RulesListProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [query, setQuery] = useQueryStates(
    {
      q: parseAsString.withDefault(""),
      pagina: parseAsInteger.withDefault(1),
    },
    { history: "push", shallow: false },
  );
  const debouncedQ = useDebouncedValue(query.q, 300);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [pendingDelete, setPendingDelete] = useState<string[] | null>(null);

  const listQuery = useQuery({
    queryKey: ["pack-rules", packName, debouncedQ, query.pagina],
    queryFn: () =>
      listPackRules(packName, {
        q: debouncedQ || undefined,
        pagina: query.pagina,
        por_pagina: PAGE_SIZE,
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      await Promise.all(ids.map((id) => deletePackRule(packName, id)));
    },
    onSuccess: (_data, ids) => {
      queryClient.invalidateQueries({ queryKey: ["pack-rules", packName] });
      setRowSelection({});
      setPendingDelete(null);
      toast.success(
        ids.length === 1 ? tr("Rule eliminada") : tr("{length} rules eliminadas", { length: ids.length }),
      );
    },
    onError: (err) => {
      toast.error(
        err instanceof Error ? err.message : tr("No se pudo eliminar. Reintentar"),
      );
    },
  });

  const canEdit = can("pack:edit");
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
            onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
            aria-label={tr("Seleccionar todas")}
            className="border-line-strong"
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(v) => row.toggleSelected(!!v)}
            aria-label={tr("Seleccionar {id}", { id: row.original.id })}
            className="border-line-strong"
          />
        ),
        enableSorting: false,
      }),
      columnHelper.accessor("id", {
        header: tr("Rule"),
        cell: ({ row }) => (
          <div className="flex min-w-0 flex-col gap-1 py-0.5">
            <Link
              href={`/packs/${packId}/rules/${encodeURIComponent(row.original.id)}`}
              className="truncate font-mono text-ui font-medium tabular-nums text-ink hover:text-accent"
              onClick={(e) => e.stopPropagation()}
              title={row.original.id}
            >
              {row.original.id}
            </Link>
            <p
              className="line-clamp-2 text-meta text-ink-faint"
              title={row.original.description || undefined}
            >
              {row.original.description || tr("Sin descripción")}
            </p>
          </div>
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
              aria-label={tr("Editar {id}", { id: row.original.id })}
              title={tr("Editar")}
              onClick={() =>
                router.push(
                  `/packs/${packId}/rules/${encodeURIComponent(row.original.id)}`,
                )
              }
            >
              <Pencil size={16} />
            </Button>
            {canEdit ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={tr("Eliminar {id}", { id: row.original.id })}
                title={tr("Eliminar")}
                className="text-ink-muted hover:text-danger"
                onClick={() => setPendingDelete([row.original.id])}
              >
                <Trash2 size={16} />
              </Button>
            ) : null}
          </div>
        ),
        enableSorting: false,
      }),
    ],
    [canEdit, packId, router],
  );

  const selectedIds = Object.keys(rowSelection).filter((id) => rowSelection[id]);
  const showTable =
    listQuery.isSuccess && (listQuery.data?.items.length ?? 0) > 0;

  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas">
      <PackSubnav packId={packId} packName={packName} />

      <div className="flex min-h-0 flex-1 flex-col p-3">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-panel">
          <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-line bg-surface-sunk px-4 py-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-medium leading-[22px] text-ink">
                {tr("Rules")}
              </h2>
              <p className="font-mono text-meta text-ink-muted">
                .opensoma/rules
              </p>
            </div>
            <Input
              id="rules-search"
              type="search"
              value={query.q}
              onChange={(e) => setQuery({ q: e.target.value, pagina: 1 })}
              placeholder="architecture.md"
              className="w-full max-w-xs"
              aria-label={tr("Buscar rules")}
            />
            {canEdit ? (
              <Button
                variant="primary"
                nativeButton={false}
                render={<Link href={`/packs/${packId}/rules/new`} />}
              >
                {tr("Crear rule")}
              </Button>
            ) : null}
          </div>

          {chips.length > 0 || typeof listQuery.data?.total === "number" ? (
            <FilterBar
              chips={chips}
              resultCount={listQuery.data?.total}
              resultLabel="rules"
              onClearAll={
                hasFilters ? () => setQuery({ q: "", pagina: 1 }) : undefined
              }
            />
          ) : null}

          <BulkActionBar count={selectedIds.length}>
            {canEdit ? (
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

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-panel">
            {listQuery.isLoading ? <TableSkeleton columns={4} rows={8} /> : null}

            {listQuery.isError ? (
              <ErrorState
                description={
                  listQuery.error instanceof Error &&
                  listQuery.error.message.includes("disco")
                    ? tr("No hay biblioteca de opensoma en el proyecto. Reintentar")
                    : tr("No se pudo cargar las rules. Reintentar")
                }
                onRetry={() => listQuery.refetch()}
              />
            ) : null}

            {listQuery.isSuccess && listQuery.data.total === 0 && !hasFilters ? (
              <EmptyState
                title={tr("Todavía no hay rules")}
                description={tr("Creá la primera rule en .opensoma/rules.")}
                actionLabel={tr("Crear rule")}
                onAction={() => router.push(`/packs/${packId}/rules/new`)}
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
                  rowSelection={rowSelection}
                  onRowSelectionChange={setRowSelection}
                  getRowId={(row) => row.id}
                  rowSize="auto"
                  onRowClick={(row) =>
                    router.push(
                      `/packs/${packId}/rules/${encodeURIComponent(row.id)}`,
                    )
                  }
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
      </div>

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
                ? tr("rule")
                : tr("{v1} rules", { v1: pendingDelete?.length ?? 0 })}
            </DialogTitle>
            <DialogDescription className="text-ui text-ink-muted">
              {tr("Se borran los archivos en disco. Esta acción no se puede deshacer.")}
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
                ? tr("Eliminar rule")
                : tr("Eliminar {v1} rules", { v1: pendingDelete?.length ?? 0 })}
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
    </div>
  );
}
