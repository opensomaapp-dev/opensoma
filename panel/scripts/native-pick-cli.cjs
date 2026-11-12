#!/usr/bin/env node
/**
 * CLI aislado para abrir el selector nativo (@bindrs/rfd).
 * Next no carga bien addons .node dentro del bundle — por eso va en proceso aparte.
 *
 * Uso:
 *   node scripts/native-pick-cli.cjs archive [dirInicial]
 *   node scripts/native-pick-cli.cjs zip [dirInicial]   (alias)
 *   node scripts/native-pick-cli.cjs document [dirInicial]   (especificación: uno o varios archivos, uno por línea)
 *
 * Imprime la ruta en stdout (vacío = cancelado). Exit 0 siempre salvo error de carga.
 */
const fs = require("node:fs");
const path = require("node:path");

const kindArg = String(process.argv[2] || "archive").toLowerCase();
const kind =
  kindArg === "folder"
    ? "folder"
    : kindArg === "document"
      ? "document"
      : "archive";
const initial =
  process.argv[3] && fs.existsSync(process.argv[3])
    ? process.argv[3]
    : process.cwd();

const rfdEntry = path.join(
  __dirname,
  "..",
  "node_modules",
  "@bindrs",
  "rfd",
  "index.js",
);

if (!fs.existsSync(rfdEntry)) {
  console.error(`No está instalado @bindrs/rfd en ${rfdEntry}`);
  process.exit(2);
}

let FileDialog;
try {
  ({ FileDialog } = require(rfdEntry));
} catch (err) {
  console.error(
    `No se pudo cargar @bindrs/rfd: ${err instanceof Error ? err.message : err}`,
  );
  process.exit(2);
}

try {
  if (kind === "folder") {
    console.error("El selector de carpeta ya no está disponible");
    process.exit(1);
  }

  const dialog =
    kind === "document"
      ? new FileDialog()
          .setTitle("Elegí los archivos para el equipo (podés elegir varios)")
          .setDirectory(initial)
          .addFilter("Documentos", [
            "md", "txt", "pdf", "docx", "doc", "rtf", "odt",
            "html", "htm", "yaml", "yml", "json", "csv", "xlsx",
          ])
          .addFilter("Todos los archivos", ["*"])
      : new FileDialog()
          .setTitle("Elegí un .zip o .rar de pack")
          .setDirectory(initial)
          .addFilter("Pack", ["zip", "rar"])
          .addFilter("Zip", ["zip"])
          .addFilter("Rar", ["rar"]);

  // Especificación: se pueden elegir varios (el pedido y el material); salen uno por línea
  if (kind === "document") {
    const many = dialog.pickFiles();
    if (many?.length) process.stdout.write(many.join("\n"));
    process.exit(0);
  }

  const selected = dialog.pickFile();

  if (selected) {
    const out =
      typeof selected === "string"
        ? selected
        : typeof selected.path === "function"
          ? selected.path()
          : "";
    if (out) process.stdout.write(out);
  }
  process.exit(0);
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
}
