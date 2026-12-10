/**
 * ¿Una propuesta para el backlog repite lo que el backlog ya tiene?
 *
 * Pasa cuando dos PCs planifican el mismo pedido: cada una deja su propuesta, y si las dos se suman el backlog queda
 * con todo dos veces (cada equipo lo redacta distinto, así que a simple vista no se nota). Acá no se decide nada: se
 * le muestra a la persona antes de sumar, y decide ella.
 *
 * Dos ítems se toman por el mismo si tienen el mismo título, o si su título empieza con el mismo código (lo que va
 * antes de « — », « - » o «: », como «H0.1 — …»). Lo que ya está terminado no cuenta: repetir un trabajo hecho es un
 * pedido nuevo.
 */
type Item = { id: string; title: string; status: string };
type Front = { key: string; title: string };

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** El código con el que empieza un título («H0.1», «E2E», «QA»), o null si no empieza con uno. */
export function codeOf(title: string): string | null {
  const m = /^(.{1,20}?)(?:\s+[—–-]\s+|:\s+)\S/.exec(title.trim());
  const code = m ? plain(m[1]) : null;
  // Una palabra sola (sin espacios): «Servicio de usuarios: alta» no empieza con un código
  return code && !code.includes(" ") ? code : null;
}

/**
 * @returns `open`: cuántos ítems sin terminar tiene el backlog · `repeats`: de cada ítem propuesto que ya está, cuál es
 */
export function planRepeats(fronts: Front[], tasks: Item[]): { open: number; repeats: { key: string; id: string; title: string }[] } {
  const open = tasks.filter((t) => t.status !== "done");
  const repeats: { key: string; id: string; title: string }[] = [];
  for (const f of fronts) {
    const title = plain(f.title);
    const code = codeOf(f.title);
    const same = open.find((t) => plain(t.title) === title) ?? (code ? open.find((t) => codeOf(t.title) === code) : undefined);
    if (same) repeats.push({ key: f.key, id: same.id, title: same.title });
  }
  return { open: open.length, repeats };
}
