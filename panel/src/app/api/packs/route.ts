import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError } from "@/lib/api/client";
import { assertCan } from "@/lib/permissions";
import {
  packCreateSchema,
  packListQuerySchema,
  type Pack,
} from "@/lib/schemas/pack";
import {
  createPackOnDisk,
  listPackFolders,
  readPack,
} from "@/lib/fs/packs-fs";
import { tr } from "@/i18n/text";

function errorResponse(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json({ message: err.message }, { status: err.status });
  }
  if (err instanceof z.ZodError) {
    return NextResponse.json(
      { message: err.issues[0]?.message ?? tr("Datos inválidos") },
      { status: 400 },
    );
  }
  console.error(err);
  return NextResponse.json(
    { message: tr("No se pudo completar la operación. Reintentar") },
    { status: 500 },
  );
}

function sortPacks(items: Pack[], orden: string): Pack[] {
  const [field, dir] = orden.split(":") as [keyof Pack | string, "asc" | "desc"];
  const mul = dir === "asc" ? 1 : -1;
  return [...items].sort((a, b) => {
    const av = a[field as keyof Pack];
    const bv = b[field as keyof Pack];
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === "string" && typeof bv === "string") {
      return av.localeCompare(bv, "es") * mul;
    }
    return String(av).localeCompare(String(bv), "es") * mul;
  });
}

export async function GET(req: Request) {
  try {
    assertCan("pack:list");
    const url = new URL(req.url);
    const query = packListQuerySchema.parse({
      q: url.searchParams.get("q") ?? "",
      orden: url.searchParams.get("orden") ?? "updated_at:desc",
      pagina: url.searchParams.get("pagina") ?? 1,
      por_pagina: url.searchParams.get("por_pagina") ?? 25,
    });

    const names = await listPackFolders();
    let items = await Promise.all(names.map((name) => readPack(name)));

    if (query.q) {
      const q = query.q.toLowerCase();
      items = items.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.profile.toLowerCase().includes(q) ||
          p.note.toLowerCase().includes(q),
      );
    }

    items = sortPacks(items, query.orden);
    const total = items.length;
    const start = (query.pagina - 1) * query.por_pagina;

    return NextResponse.json({
      items: items.slice(start, start + query.por_pagina),
      total,
      pagina: query.pagina,
      por_pagina: query.por_pagina,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: Request) {
  try {
    assertCan("pack:create");
    const body = packCreateSchema.parse(await req.json());
    const pack = await createPackOnDisk(body);
    return NextResponse.json(pack, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
