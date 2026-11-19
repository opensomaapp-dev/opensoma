/**
 * El **cupo de cada oficina**: qué PC tiene qué herramienta sin cupo (su plan se agotó) y hasta cuándo, y a cuáles
 * conviene pasarles un frente que se frenó por eso. Cada PC lo informa con su estado (`salud.sinCupo` del resumen,
 * `desktop/lib/quota.cjs`); esta PC lo lee de `/api/tools/limits`. Sin React ni nada del navegador: se prueba suelto.
 */
export type FloorQuota = {
  /** El nombre con que la PC figura en el tablero del proyecto */
  name: string;
  online: boolean;
  /** false: no se sabe (apagada, o con un opensoma anterior que no lo informa) */
  known: boolean;
  /** Sus herramientas sin cupo, la que antes se renueva primero */
  out: { tool: string; until: number }[];
};

/** Lo que informa una PC (`{ herramienta: hasta cuándo }`), como lista ordenada y sin lo que ya se renovó. */
export function quotaOf(name: string, online: boolean, sinCupo: Record<string, number> | null | undefined, now = Date.now()): FloorQuota {
  const out = Object.entries(sinCupo ?? {})
    .filter(([, until]) => typeof until === "number" && until > now)
    .map(([tool, until]) => ({ tool, until }))
    .sort((a, b) => a.until - b.until);
  return { name, online, known: online && sinCupo !== null && sinCupo !== undefined, out };
}

/** Las herramientas que nombra un frente frenado («codex, cursor»). */
export const stalledTools = (tool: string | null | undefined): string[] =>
  String(tool ?? "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

/**
 * A qué PCs conviene pasarles un frente que se frenó sin cupo en `tools`: las que están en línea, informan su cupo y
 * no tienen agotada **ninguna** de esas herramientas. No dice que las tengan instaladas: eso se ve en cada piso.
 * @param except  la PC que lo tiene ahora
 */
export function whoCanTake(tools: string[], floors: FloorQuota[], except: string | null): string[] {
  if (!tools.length) return [];
  return floors.filter((f) => f.name !== except && f.online && f.known && !f.out.some((o) => tools.includes(o.tool))).map((f) => f.name);
}

/** ¿Esa PC figura sin cupo de alguna de esas herramientas? (para avisarlo al elegir a quién pasarle un frente) */
export function isOut(pc: string, tools: string[], floors: FloorQuota[]): boolean {
  return Boolean(floors.find((f) => f.name === pc)?.out.some((o) => tools.includes(o.tool)));
}
