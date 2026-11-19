/**
 * Copia el juego de la Oficina del panel (`panel/src/lib/office/`) a la app (`src/office/game/`): el motor,
 * el dibujo, el arte y la lectura de la sesión son los mismos, así la oficina del celular se ve y se mueve igual que
 * la de la PC. Se copia (no se importa de afuera) para que la app se arme sola, sin depender de otra carpeta.
 *
 * Uso (desde `mobile/app/`): node scripts/copy-office.mjs
 * Correrlo cada vez que cambie la Oficina del panel o su arte (`art/clean.mjs` regenera `art/atlas.ts`;
 * `art/building.mjs`, `art/building-atlas.ts`).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const FROM = join(HERE, "..", "..", "..", "panel", "src", "lib", "office");
const TO = join(HERE, "..", "src", "office", "game");

/** Lo que usa el juego: sin React ni nada del panel (lo demás de la Oficina del celular está en `src/office/`). */
const FILES = [
  "engine.ts",
  "draw.ts",
  "camera.ts",
  "minimap.ts",
  "sprites.ts",
  "desk.ts",
  "stats.ts",
  "demo.ts",
  "source.ts",
  "art/atlas.ts",
  // La oficina clara: las personas que se visten y su arte (muebles claros y personas)
  "people.ts",
  "art/atlas-clara.ts",
  // El edificio (el proyecto con varias oficinas): su lógica, su dibujo y su arte
  "building.ts",
  "building-draw.ts",
  "art/building-atlas.ts",
  // (y el edificio de la oficina clara: de día y más hondo, con la cocina de cada sala)
  "art/building-atlas-clara.ts",
];

for (const f of FILES) {
  const src = readFileSync(join(FROM, f), "utf8");
  const out = join(TO, f);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `// Copiado de panel/src/lib/office/${f} por scripts/copy-office.mjs: no editar acá.\n${src}`);
}
console.log(`Listo: ${FILES.length} archivos de la Oficina en src/office/game/`);
