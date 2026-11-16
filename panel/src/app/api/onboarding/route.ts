import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { TOOL_IDS } from "@opensoma/run/doctor.mjs";
import { clearAuthFailure } from "@opensoma/run/limits.mjs";
import { errorResponse } from "@/lib/api/route-errors";
import { ApiError } from "@/lib/api/client";
import { getProjectRoot } from "@/lib/fs/packs-fs";
import { forgetToolsOverview, toolsOverviewAsync } from "@/lib/fs/tools-overview";
import { tr } from "@/i18n/text";

export const dynamic = "force-dynamic";

/**
 * GET [?revisar=1|fondo] → herramientas de esta PC (instaladas, con sesión, cómo instalarlas o entrar) y si el proyecto
 * ya tiene equipo. Sin `revisar` puede devolver lo recordado (y renovarlo por detrás). `revisar=1` espera una revisión
 * nueva; `revisar=fondo` devuelve lo recordado y pide la revisión por detrás (el celular y las otras PCs: iniciar
 * sesión en una herramienta no avisa, y ellos no pueden esperar los ~30 s que tarda revisar).
 */
export async function GET(req: Request) {
  try {
    const root = getProjectRoot();
    const revisar = new URL(req.url).searchParams.get("revisar");
    const fresh = revisar === "1" ? true : revisar === "fondo" ? ("background" as const) : false;
    return NextResponse.json({
      tools: await toolsOverviewAsync(fresh),
      project: { root, hasTeam: fs.existsSync(path.join(root, "team.yaml")) },
    });
  } catch (err) {
    return errorResponse(err);
  }
}

const actionSchema = z.object({
  tool: z.enum(TOOL_IDS as [string, ...string[]]),
  action: z.enum(["install", "login", "clear"]),
});

/**
 * POST { tool, action }:
 * - install / login: abre una terminal del sistema con ese comando (el comando sale de la tabla del motor, no del navegador);
 *   instalar o iniciar sesión lo hace la persona en esa terminal.
 * - clear: "ya inicié sesión" (deja de figurar como vencida).
 */
export async function POST(req: Request) {
  try {
    const { tool, action } = actionSchema.parse(await req.json());
    if (action === "clear") {
      clearAuthFailure(tool);
      forgetToolsOverview();
      return NextResponse.json({ ok: true });
    }
    const t = (await toolsOverviewAsync()).find((x) => x.id === tool);
    const command = action === "install" ? t?.install : t?.login;
    if (!t || !command) throw new ApiError(tr("No hay comando para eso"), 400);
    openTerminal(`${t.name}: ${action === "install" ? "instalar" : tr("iniciar sesión")}`, command);
    return NextResponse.json({ ok: true, command });
  } catch (err) {
    return errorResponse(err);
  }
}

function openTerminal(title: string, command: string) {
  const done = tr("Cuando termines, volvé a opensoma y tocá 'Volver a revisar'.");
  if (process.platform === "win32") {
    // PowerShell con -EncodedCommand: el comando llega tal cual (comillas, | iex…) sin pasar por cmd
    const q = (s: string) => `'${s.replace(/'/g, "''")}'`; // texto literal de PowerShell
    const script = `$Host.UI.RawUI.WindowTitle = ${q(title)}\nWrite-Host ${q(`> ${command}`)} -ForegroundColor Cyan\n${command}\nWrite-Host ''\nWrite-Host ${q(done)} -ForegroundColor Green`;
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    spawn("cmd.exe", ["/c", "start", '""', "powershell", "-NoExit", "-EncodedCommand", encoded], { detached: true, stdio: "ignore", windowsVerbatimArguments: true }).unref();
    return;
  }
  const file = path.join(os.tmpdir(), `opensoma-${Date.now()}.command`);
  fs.writeFileSync(file, `#!/bin/sh\necho '> ${command.replace(/'/g, "'\\''")}'\n${command}\necho\necho '${done}'\nexec "$SHELL"\n`, { mode: 0o755 });
  const [cmd, args] = process.platform === "darwin" ? ["open", ["-a", "Terminal", file]] : ["x-terminal-emulator", ["-e", file]];
  spawn(cmd, args, { detached: true, stdio: "ignore" }).unref();
}
