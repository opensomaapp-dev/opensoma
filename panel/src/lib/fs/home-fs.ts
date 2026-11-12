import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { listRuns } from "@/lib/fs/runs-fs";
import { readTeamMcp, toolsState } from "@/lib/fs/tools-fs";
import { listTasks } from "@opensoma/board/store.mjs";
import { listQuestions } from "@opensoma/run/questions.mjs";
import { listToolChats } from "@opensoma/run/tool-chat.mjs";
import { loadFlows, secretVarFor } from "@opensoma/flows/store.mjs";
import { hasSecret } from "@opensoma/lib/secrets.mjs";
import { summarize } from "@opensoma/run/observability.mjs";
import { consumptionOf } from "@/lib/fs/consumption";
import { porTemas } from "@/lib/live/memo";

import { needsToolLogin } from "@opensoma/lib/mcp-login-hosts.mjs";
import { tr } from "@/i18n/text";
/**
 * Pantalla Inicio: lo que pasa en el proyecto de un vistazo (sesión activa, lo que espera por vos, gasto, tareas,
 * integraciones y lo último). Todo sale de lo que ya guarda opensoma; nada se calcula dos veces en el navegador.
 */

const git = (cwd: string, args: string[]) => {
  try {
    const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true, timeout: 3000 });
    return r.status === 0 ? r.stdout.trim() : "";
  } catch {
    return "";
  }
};

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export type Attention = { kind: "aprobacion" | "consulta" | "integracion"; text: string; href: string };

/**
 * Lo de Inicio, recordado mientras no cambie nada de lo que muestra (ver `lib/live/`): pedirlo de nuevo sin cambios
 * no lee nada. Se recalcula igual cada 30 s (el día que pasa a otro, una sesión cuyo proceso se cortó).
 */
export function inicio() {
  const root = getProjectRoot();
  return porTemas(`inicio:${root}`, root, ["sesiones", "consumo", "tablero", "equipo", "chats", "integraciones", "git"], () => calcularInicio(root), { maxAgeMs: 30_000 });
}

/** Nombre y rama de git: dos programas por pedido; solo cambian si cambia algo en `.git`. */
function gitDe(root: string) {
  return porTemas(`inicio-git:${root}`, root, ["git"], () => ({ name: git(root, ["config", "user.name"]), branch: git(root, ["rev-parse", "--abbrev-ref", "HEAD"]) }), { maxAgeMs: 10 * 60_000 });
}

async function calcularInicio(root: string) {
  const g = await gitDe(root);
  const fullName = g.name || os.userInfo().username;
  const runs = listRuns();
  const now = new Date();
  const month = dayKey(now).slice(0, 7);
  const today = dayKey(now);

  let sesionesMes = 0;
  for (const r of runs) if (dayKey(new Date(r.createdAt)).startsWith(month)) sesionesMes += 1;

  // Consumo de IA (de la observabilidad: cada llamada en su día, con lo que informa cada herramienta)
  const calls = await consumptionOf(root);
  const first14 = new Date(now);
  first14.setDate(first14.getDate() - 13);
  const mes = summarize(calls, { from: `${month}-01`, to: today });
  const hoy = summarize(calls, { from: today, to: today });
  const last14 = summarize(calls, { from: dayKey(first14), to: today });
  const days: { dia: string; tokens: number; usd: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const x = last14.byDay.find((b: { day: string }) => b.day === dayKey(d));
    days.push({ dia: dayKey(d), tokens: x?.tokens ?? 0, usd: (x?.costReal ?? 0) + (x?.costEquivalent ?? 0) });
  }

  // Lo que espera por vos: aprobaciones, consultas de los agentes e integraciones sin conectar
  const atencion: Attention[] = [];
  for (const r of runs.filter((x) => x.status === "waiting_approval")) {
    let gate = "";
    try {
      gate = JSON.parse(fs.readFileSync(path.join(root, ".opensoma", "runs", r.id, "state.json"), "utf8"))?.gate?.message ?? "";
    } catch {}
    atencion.push({ kind: "aprobacion", text: gate || tr("La sesión {id} espera tu aprobación", { id: r.id }), href: `/sessions/${r.id}` });
  }
  for (const r of runs.filter((x) => x.pendingQuestions)) {
    for (const q of listQuestions(root, r.id).filter((x: { answer: string | null }) => x.answer === null).slice(0, 3)) {
      atencion.push({ kind: "consulta", text: `${q.from} te pregunta: ${String(q.question).split("\n")[0].slice(0, 140)}`, href: `/sessions/${r.id}` });
    }
  }

  // Integraciones del equipo y si están listas
  const { catalog, oauth } = toolsState();
  const mcp = readTeamMcp();
  const integraciones = Object.entries(mcp).map(([name, s]) => {
    const title = catalog.find((c: { name: string }) => c.name === name)?.title ?? name;
    let ok = true;
    let detalle = "lista";
    if (s.auth === "tool" || (s.auth === "oauth" && s.url && needsToolLogin(s.url))) {
      // El acceso lo tiene cada herramienta (ej. Figma): se ve con "Probar conexión" en Integraciones
      detalle = tr("se conecta en cada herramienta");
    } else if (s.auth === "oauth") {
      ok = Boolean(oauth[name]?.connected);
      detalle = ok ? "conectada" : tr("falta conectar");
    } else if (s.command === "opensoma" && (s.args ?? []).includes("flujos-mcp")) {
      const flows = loadFlows(root);
      const missing = flows.filter((f: { id: string; auth: { tipo: string } }) => f.auth.tipo !== "ninguna" && !hasSecret(secretVarFor(f.id), root));
      ok = flows.length > 0 && !missing.length;
      detalle = !flows.length ? tr("sin flujos") : missing.length ? tr("falta una clave") : tr("{n, plural, one {# flujo} other {# flujos}}", { n: flows.length });
    } else {
      const vars = [...Object.values(s.env ?? {}), ...Object.values(s.headers ?? {}), ...(s.url ? [s.url] : [])].flatMap((v) => [...String(v).matchAll(/\$\{([A-Z0-9_]+)\}/gi)].map((m) => m[1]));
      if (vars.some((v) => !hasSecret(v, root))) {
        ok = false;
        detalle = tr("falta la clave");
      }
    }
    if (!ok) atencion.push({ kind: "integracion", text: `${title}: ${detalle}`, href: "/integrations" });
    return { name, title, ok, detalle };
  });

  // Tareas del tablero
  const tasks = listTasks(root) as { status: string }[];
  const tareas = { todo: tasks.filter((t) => t.status === "todo").length, doing: tasks.filter((t) => t.status === "doing").length, done: tasks.filter((t) => t.status === "done").length };

  const activa = runs.find((r) => r.working) ?? runs.find((r) => r.status === "waiting_approval") ?? null;

  return {
    nombre: fullName.split(/\s+/)[0] || "",
    proyecto: path.basename(root),
    rama: g.branch || null,
    equipo: fs.existsSync(path.join(root, "team.yaml")),
    sesiones: { total: runs.length, mes: sesionesMes, activas: runs.filter((r) => r.working).length },
    consumo: {
      mesTokens: mes.tokens.total,
      hoyTokens: hoy.tokens.total,
      mesCostReal: mes.costReal,
      mesCostEquivalente: mes.costEquivalent,
      mesCreditos: mes.credits as { unit: string; amount: number }[],
      cobertura: mes.coverage.tokens as number | null,
      llamadasMes: mes.calls,
      dias: days,
    },
    tareas,
    activa,
    recientes: runs.slice(0, 6),
    atencion,
    integraciones,
    chats: listToolChats(root).slice(0, 4),
  };
}

export type Inicio = Awaited<ReturnType<typeof calcularInicio>>;
