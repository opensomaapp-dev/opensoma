import { ApiError } from "./client";
import { tr } from "@/i18n/text";

export type FieldType = "texto" | "numero" | "si_no" | "fecha" | "lista" | "grupo";

export type Field = {
  nombre: string;
  tipo: FieldType;
  obligatorio?: boolean;
  descripcion?: string;
  ejemplo?: string | number | boolean | null;
  de?: Exclude<FieldType, "lista">;
  campos?: Field[];
};

export type Flow = {
  id: string;
  nombre: string;
  descripcion: string;
  url: string;
  metodo: "POST" | "GET" | "PUT" | "PATCH" | "DELETE";
  auth: { tipo: "ninguna" | "header" | "bearer" | "basic"; header?: string; usuario?: string };
  entrada: Field[];
  salida: Field[];
  esperaSeg?: number;
};

export type FlowTestResult = { ok: boolean; status: number; data: unknown; text: string; ms: number; error?: string; avisos?: string[] };

async function parse<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body?.message ?? tr("Error {status}", { status: res.status }), res.status);
  return body as T;
}

/** claves: nombres de las claves de flujos ya cargadas (FLUJO_<ID>_CLAVE), sin valores. */
export async function getFlows(): Promise<{ flujos: Flow[]; claves: string[] }> {
  return parse(await fetch("/api/tools/flows"));
}

export async function saveFlows(flujos: Flow[]): Promise<{ flujos: Flow[] }> {
  return parse(await fetch("/api/tools/flows", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ flujos }) }));
}

export async function testFlow(flujo: Flow, datos: unknown): Promise<FlowTestResult> {
  return parse(await fetch("/api/tools/flows", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "probar", flujo, datos }) }));
}
