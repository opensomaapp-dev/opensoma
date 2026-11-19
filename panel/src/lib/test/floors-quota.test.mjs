// El cupo de cada oficina (`lib/floors-quota.ts`): quién está sin cupo de qué, y a quién pasarle un frente frenado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isOut, quotaOf, stalledTools, whoCanTake } from "../floors-quota.ts";

const NOW = Date.parse("2026-11-16T15:00:00Z");
const H = 3_600_000;

test("el cupo de una PC: sus herramientas agotadas, la que antes se renueva primero; lo vencido no cuenta", () => {
  assert.deepEqual(quotaOf("PC-A", true, { cursor: NOW + 3 * H, codex: NOW + H, kiro: NOW - 1 }, NOW), { name: "PC-A", online: true, known: true, out: [{ tool: "codex", until: NOW + H }, { tool: "cursor", until: NOW + 3 * H }] });
  // Con todo el cupo: se sabe, y no hay nada agotado
  assert.deepEqual(quotaOf("PC-B", true, {}, NOW), { name: "PC-B", online: true, known: true, out: [] });
  // Un opensoma anterior no lo informa; una PC apagada tampoco: no se sabe
  assert.equal(quotaOf("PC-C", true, undefined, NOW).known, false);
  assert.equal(quotaOf("PC-D", false, { codex: NOW + H }, NOW).known, false);
});

test("a quién pasarle un frente frenado: las PCs en línea que informan su cupo y no tienen agotada ninguna de sus herramientas", () => {
  const floors = [
    quotaOf("PC-A", true, { codex: NOW + H }, NOW),
    quotaOf("PC-B", true, {}, NOW),
    quotaOf("PC-C", true, { cursor: NOW + H }, NOW),
    quotaOf("PC-D", true, { claude: NOW + H }, NOW),
    quotaOf("PC-VIEJA", true, undefined, NOW),
    quotaOf("PC-OFF", false, {}, NOW),
  ];
  assert.deepEqual(stalledTools("codex, cursor"), ["codex", "cursor"]);
  assert.deepEqual(stalledTools(null), []);
  assert.deepEqual(whoCanTake(["codex", "cursor"], floors, "PC-A"), ["PC-B", "PC-D"]);
  assert.deepEqual(whoCanTake(["codex"], floors, "PC-B"), ["PC-C", "PC-D"], "la que lo tiene no se propone");
  assert.deepEqual(whoCanTake([], floors, "PC-A"), [], "sin saber qué herramienta falta no se propone nada");
  assert.deepEqual([isOut("PC-A", ["codex"], floors), isOut("PC-B", ["codex"], floors), isOut("PC-NUEVA", ["codex"], floors)], [true, false, false]);
});
