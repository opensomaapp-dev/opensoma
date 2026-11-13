import { c } from "../lib/ui.mjs";
import { applySecrets } from "../lib/secrets.mjs";

/** Corre el arquitecto de equipos sobre una propuesta de .opensoma/propuestas (opensoma la crea y lanza esto). */
export async function runPropose(projectRoot, id) {
  if (!id) {
    console.error(c.red("  Falta el id de la propuesta"));
    process.exitCode = 1;
    return;
  }
  applySecrets(projectRoot);
  const { runArchitect } = await import("../architect/index.mjs");
  const s = await runArchitect(projectRoot, id, { log: (l) => console.log(`  ${l}`) });
  if (s.status === "lista") console.log(c.green(`  ✓ propuesta ${id} lista`));
  else {
    console.error(c.red(`  ✗ ${s.error ?? s.status}`));
    for (const p of s.problems ?? []) console.error(`    · ${p}`);
    process.exitCode = 1;
  }
}
