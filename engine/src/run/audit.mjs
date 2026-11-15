/**
 * **Auditoría** del proyecto (etapa 6 de docs/es/arquitectura/18-propuesta-varias-oficinas.md): quién pidió, aprobó o
 * cambió qué, desde dónde y cuándo, en un solo listado que se puede exportar.
 *
 * Junta lo que ya queda registrado en tres lugares:
 *  - **las sesiones** de esta PC: cada acción de una persona (`recordPersonAction`: lanzar, aprobar, pedir cambios,
 *    detener, responder…), con su cuenta, su PC y si vino de la ventana, del celular o de otra PC;
 *  - **el tablero del proyecto**: cada cambio es un commit en el repositorio remoto, con quién lo subió
 *    (`sharedBoardHistory`), así que acá entran los de **todas** las PCs;
 *  - **las integraciones** hechas en esta PC.
 *
 * Las acciones sobre sesiones de otras PCs están en esas PCs (cada una audita lo suyo); lo que es de todas, el tablero,
 * se ve completo desde cualquiera.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { runsDir } from "./engine.mjs";
import { sharedBoardHistory } from "../board/shared.mjs";

const MAX_RUNS = 300;
const ACTION = {
  start: "lanzó la sesión",
  approve: "aprobó",
  reject: "pidió cambios",
  resume: "retomó la sesión",
  stop: "detuvo la sesión",
  guide: "dio una indicación",
  skip: "salteó una tarea",
  role: "cambió la herramienta de un rol",
  changes: "pidió correcciones sobre el código",
  answer: "respondió una consulta",
  takeover: "tomó el control de un paso",
  return: "devolvió el control de un paso",
  delete: "eliminó la sesión",
  publish: "publicó la sesión para otras PCs",
  bring: "trajo la sesión de otra PC",
};
const VIA = { panel: "opensoma", celular: "celular", pc: "otra PC" };
const s = (v, max = 200) => (v === null || v === undefined ? "" : String(v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max));

/**
 * @param {string} projectRoot
 * @param {{ max?: number }} [opts]
 * @returns {{ at: string, source: "sesion"|"tablero"|"integracion", who: string, floor: string, via: string, what: string, ref: string, detail: string }[]}
 *   la más nueva primero · `who`: la cuenta (o el nombre de git, en el tablero) · `floor`: la PC que lo hizo ·
 *   `via`: opensoma, celular u otra PC (con su nombre) · `ref`: la sesión o la tarea
 */
export function auditLog(projectRoot, { max = 2000 } = {}) {
  const rows = [];
  let ids = [];
  try {
    ids = readdirSync(runsDir(projectRoot)).sort().reverse().slice(0, MAX_RUNS);
  } catch {
    /* sin sesiones todavía */
  }
  for (const id of ids) {
    const dir = join(runsDir(projectRoot), id);
    let state = null;
    try {
      state = JSON.parse(readFileSync(join(dir, "state.json"), "utf8"));
    } catch {
      continue;
    }
    if (state?.integration) {
      rows.push({ at: s(state.createdAt, 40), source: "integracion", who: s(state.integration.by?.account), floor: s(state.integration.by?.floor, 80), via: VIA.panel, what: `integró los frentes ${(state.integration.fronts ?? []).map((f) => s(f, 12)).join(", ")}`, ref: id, detail: s(state.branch, 120) });
    }
    const file = join(dir, "events.jsonl");
    if (!existsSync(file)) continue;
    let text = "";
    try {
      text = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const line of text.split("\n")) {
      // La mayoría de los eventos son de los agentes: solo se abren los de una persona
      if (!line.includes('"person_action"')) continue;
      let e;
      try {
        e = JSON.parse(line);
      } catch {
        continue;
      }
      if (e?.type !== "person_action") continue;
      const by = e.by ?? {};
      const via = by.via === "pc" ? `${VIA.pc}${by.fromFloor ? ` (${s(by.fromFloor, 80)})` : ""}` : by.via === "celular" ? `${VIA.celular}${by.deviceName ? ` (${s(by.deviceName, 80)})` : ""}` : VIA.panel;
      const detail = ["gate", "task", "role", "tool", "step"].filter((k) => e[k] !== undefined && e[k] !== null).map((k) => `${k}: ${s(e[k], 120)}`).join(" · ");
      rows.push({ at: s(e.at, 40), source: "sesion", who: s(by.account), floor: s(by.floor, 80), via, what: ACTION[e.action] ?? s(e.action, 40), ref: id, detail });
    }
  }
  // El tablero del proyecto: lo que subió cada PC (el nombre es el de git de quien lo subió)
  for (const h of sharedBoardHistory(projectRoot, { max: 1000 })) {
    const what = s(h.text, 200).replace(/^Tablero:\s*/, "");
    rows.push({ at: s(h.at, 40), source: "tablero", who: s(h.email) || s(h.name), floor: "", via: "", what, ref: (what.match(/P-\d+/) ?? [""])[0], detail: s(h.name, 80) });
  }
  return rows.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, max);
}

/** Una celda de CSV: entre comillas, y sin que una planilla la tome por una fórmula (=, +, -, @ al principio). */
const cell = (v) => {
  const t = String(v ?? "");
  return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`;
};

/** La auditoría como CSV (para abrir en una planilla o guardarla). */
export function auditCsv(rows) {
  const head = ["fecha", "origen", "quien", "pc", "desde", "que", "referencia", "detalle"];
  const lines = rows.map((r) => [r.at, r.source, r.who, r.floor, r.via, r.what, r.ref, r.detail].map(cell).join(","));
  // Con marca de orden de bytes: Excel lo abre con los acentos bien
  return `﻿${head.join(",")}\r\n${lines.join("\r\n")}\r\n`;
}

/** La auditoría completa del proyecto como CSV, lista para descargar. */
export function auditCsvFor(projectRoot) {
  return auditCsv(auditLog(projectRoot, { max: 20_000 }));
}
