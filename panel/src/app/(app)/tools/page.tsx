import { redirect } from "next/navigation";

/** "Herramientas" pasó a llamarse "Integraciones": la dirección vieja (links guardados) sigue funcionando. */
export default async function HerramientasPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) if (typeof v === "string") q.set(k, v);
  redirect(`/integrations${q.size ? `?${q}` : ""}`);
}
