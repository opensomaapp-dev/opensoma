import type {
  Pack,
  PackCreateInput,
  PackListQuery,
  PackListResult,
  PackUpdateInput,
} from "@/lib/schemas/pack";
import { ApiError } from "./client";
import { tr } from "@/i18n/text";

async function parseJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      typeof data?.message === "string"
        ? data.message
        : tr("No se pudo completar la operación. Reintentar"),
      res.status,
    );
  }
  return data as T;
}

export async function listPacks(
  rawQuery: Partial<PackListQuery> = {},
): Promise<PackListResult> {
  const params = new URLSearchParams();
  if (rawQuery.q) params.set("q", rawQuery.q);
  if (rawQuery.orden) params.set("orden", rawQuery.orden);
  if (rawQuery.pagina) params.set("pagina", String(rawQuery.pagina));
  if (rawQuery.por_pagina) params.set("por_pagina", String(rawQuery.por_pagina));
  const qs = params.toString();
  const res = await fetch(`/api/packs${qs ? `?${qs}` : ""}`);
  return parseJson(res);
}

export async function getPack(id: string): Promise<Pack> {
  const res = await fetch(`/api/packs/${encodeURIComponent(id)}`);
  return parseJson(res);
}

export async function createPack(input: PackCreateInput): Promise<Pack> {
  const res = await fetch("/api/packs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseJson(res);
}

export async function updatePack(
  id: string,
  input: PackUpdateInput,
): Promise<Pack> {
  const res = await fetch(`/api/packs/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return parseJson(res);
}

export async function deletePack(id: string): Promise<void> {
  const res = await fetch(`/api/packs/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  await parseJson(res);
}

export async function exportPack(id: string): Promise<void> {
  const res = await fetch(`/api/packs/${encodeURIComponent(id)}/export`);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(
      typeof data?.message === "string"
        ? data.message
        : tr("No se pudo exportar el pack. Reintentar"),
      res.status,
    );
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const cd = res.headers.get("Content-Disposition");
  const match = cd?.match(/filename="([^"]+)"/);
  a.download = match?.[1] ?? `${id}.zip`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importPack(
  source: unknown | File | { path: string },
  options?: { force?: boolean },
): Promise<Pack> {
  const qs = options?.force ? "?force=1" : "";

  if (
    source &&
    typeof source === "object" &&
    !(source instanceof File) &&
    "path" in source &&
    typeof (source as { path: unknown }).path === "string"
  ) {
    const res = await fetch(`/api/packs/import${qs}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: (source as { path: string }).path }),
    });
    return parseJson(res);
  }

  if (typeof File !== "undefined" && source instanceof File) {
    const isArchive =
      /\.(zip|rar)$/i.test(source.name) ||
      source.type.includes("zip") ||
      source.type.includes("rar") ||
      source.type === "application/octet-stream";
    if (isArchive) {
      const res = await fetch(`/api/packs/import${qs}`, {
        method: "POST",
        headers: {
          "Content-Type": /\.rar$/i.test(source.name)
            ? "application/vnd.rar"
            : "application/zip",
        },
        body: await source.arrayBuffer(),
      });
      return parseJson(res);
    }
    const text = await source.text();
    const bundle = JSON.parse(text) as unknown;
    const res = await fetch(`/api/packs/import${qs}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bundle),
    });
    return parseJson(res);
  }
  const res = await fetch(`/api/packs/import${qs}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(source),
  });
  return parseJson(res);
}
