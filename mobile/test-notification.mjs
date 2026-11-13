// Aviso de prueba al celular, sin poner a trabajar a ningún agente (no gasta uso de las herramientas).
//
// Simula en un proyecto una corrida que pide aprobación: opensoma la ve (vigila los proyectos recientes) y manda el
// aviso al celular vinculado, por el puente y Expo Push. Al final borra la corrida de prueba.
//
// Uso (con opensoma abierto y el celular vinculado):
//   node C:\Workspaces\opensoma\mobile\test-notification.mjs C:\Workspaces\prueba-documento
//
// El proyecto tiene que estar entre los recientes de opensoma (haberlo abierto alguna vez).

import { appendFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const project = resolve(process.argv[2] ?? process.cwd());
if (!existsSync(join(project, ".opensoma"))) {
  console.error(`  ✗ ${project} no es un proyecto de opensoma (no tiene la carpeta .opensoma).`);
  process.exit(1);
}

const id = `aviso-prueba-${Date.now().toString(36)}`;
const dir = join(project, ".opensoma", "runs", id);
const events = join(dir, "events.jsonl");
const line = (e) => appendFileSync(events, `${JSON.stringify({ at: new Date().toISOString(), ...e })}\n`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(dir, { recursive: true });
writeFileSync(events, "");
line({ type: "run_started", order: "Aviso de prueba de opensoma" });
console.log(`  · Corrida de prueba creada en ${project}`);
console.log("  · Esperando que opensoma la vea (10 s)…");
// opensoma no avisa lo que ya había cuando ve una corrida por primera vez: primero la ve, después llega el aviso
await sleep(10_000);

line({ type: "gate", key: "prueba", message: "Este es un aviso de prueba de opensoma: si lo ves en el celular, los avisos funcionan." });
console.log("  ✓ Aviso enviado: en unos segundos tiene que llegarte \"Aprobación pendiente\" al celular.");
console.log("    (Si tenés otro proyecto abierto en opensoma, el título empieza con el nombre de este.)");

// Se deja un rato para que opensoma lo lea y después se borra (no queda nada en el proyecto)
await sleep(15_000);
rmSync(dir, { recursive: true, force: true });
console.log("  · Corrida de prueba borrada.");
