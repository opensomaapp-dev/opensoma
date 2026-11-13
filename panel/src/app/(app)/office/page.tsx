import { OficinaPage } from "@/components/office/OfficePage";

// La Oficina: el equipo de una sesión trabajando como robots (`components/office/`, con el juego en `lib/office/`)
export default async function Oficina({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { run, piso, proyecto } = await searchParams;
  const ok = (v: unknown, re: RegExp): v is string => typeof v === "string" && re.test(v);
  // ?piso=<pc>&proyecto=<id>: una sesión de otra PC de la cuenta (desde el inicio de opensoma)
  const initialPiso = ok(piso, /^[A-Za-z0-9]{4,64}$/) ? { pc: piso, proyecto: ok(proyecto, /^[\w-]{1,80}$/) ? proyecto : null } : null;
  return <OficinaPage initialRun={ok(run, /^[\w-]{1,80}$/) ? run : null} initialPiso={initialPiso} />;
}
