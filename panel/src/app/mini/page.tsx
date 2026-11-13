import { OficinaMini } from "@/components/office/OfficeMini";

// La oficina de una sesión, sola (sin la barra ni el menú del panel): la muestra el inicio de opensoma en su ventanita.
// Va fuera de `(app)` para no traer el marco del panel.
export default async function Mini({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { run } = await searchParams;
  const runId = typeof run === "string" && /^[\w-]{4,64}$/.test(run) ? run : null;
  return runId ? <OficinaMini runId={runId} /> : null;
}
