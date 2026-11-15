import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api/route-errors";
import { engineCall } from "@/lib/engine-worker";
import { getProjectRoot } from "@/lib/fs/packs-fs";

export const dynamic = "force-dynamic";

export type AuditRow = { at: string; source: "sesion" | "tablero" | "integracion"; who: string; floor: string; via: string; what: string; ref: string; detail: string };

/**
 * GET → la auditoría del proyecto (`run/audit.mjs` del motor): quién pidió, aprobó o cambió qué, desde dónde y cuándo,
 * en las sesiones de esta PC, en el tablero del proyecto (de todas las PCs) y en las integraciones.
 * Con `?formato=csv` baja todo como planilla. No está en la lista de lo que puede pedir el celular ni otra PC.
 */
export async function GET(req: Request) {
  try {
    const root = getProjectRoot();
    if (new URL(req.url).searchParams.get("formato") === "csv") {
      const csv = await engineCall<string>("run/audit.mjs", "auditCsvFor", [root], { timeoutMs: 120_000 });
      return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="auditoria-${new Date().toISOString().slice(0, 10)}.csv"` } });
    }
    return NextResponse.json({ rows: await engineCall<AuditRow[]>("run/audit.mjs", "auditLog", [root, { max: 2000 }], { timeoutMs: 120_000 }) });
  } catch (err) {
    return errorResponse(err);
  }
}
