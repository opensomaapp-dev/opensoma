import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { CONSOLE_TOOLS, consoleCommand, loginConsoleCommand } from "@opensoma/run/tool-console.mjs";
import { commandLine } from "@opensoma/run/handoff.mjs";
import { ApiError } from "@/lib/api/client";
import { errorResponse } from "@/lib/api/route-errors";
import { getProjectRoot } from "@/lib/fs/packs-fs";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  tool: z.enum(CONSOLE_TOOLS as [string, ...string[]]),
  role: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/).nullable().optional(),
  // En vez de la consola, el login de la herramienta en una integración que no acepta el de opensoma (ej. Figma)
  login: z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/).nullable().optional(),
});

/**
 * Sin opensoma: abre la consola nativa de una herramienta (como un rol, si se puede) en una ventana de terminal del
 * sistema, en la carpeta del proyecto. El comando lo arma el motor; de la página solo llegan la herramienta y el rol.
 */
export async function POST(req: Request) {
  try {
    const { tool, role, login } = bodySchema.parse(await req.json());
    let c;
    try {
      c = login ? await loginConsoleCommand(getProjectRoot(), tool, login) : consoleCommand(getProjectRoot(), tool, role ?? null);
    } catch (err) {
      throw new ApiError(err instanceof Error ? err.message : String(err), 400);
    }
    const line = commandLine({ exe: c.exe, args: c.args });
    const isWin = process.platform === "win32";
    const script = path.join(os.tmpdir(), `opensoma-consola-${Date.now()}.${isWin ? "cmd" : "command"}`);
    if (isWin) {
      fs.writeFileSync(script, `@echo off\r\ntitle ${c.title.replace(/[&|<>^%]/g, "")}\r\ncd /d "${c.cwd}"\r\n${c.hint ? `echo ${c.hint.replace(/[&|<>^%]/g, "")}\r\n` : ""}${line}\r\n`);
      spawn("cmd.exe", ["/c", "start", '""', `"${script}"`], { detached: true, stdio: "ignore", windowsVerbatimArguments: true }).unref();
    } else {
      fs.writeFileSync(script, `#!/bin/sh\ncd "${c.cwd}"\n${line}\nexec "$SHELL"\n`, { mode: 0o755 });
      const [cmd, args] = process.platform === "darwin" ? ["open", ["-a", "Terminal", script]] : ["x-terminal-emulator", ["-e", script]];
      spawn(cmd, args, { detached: true, stdio: "ignore" }).unref();
    }
    return NextResponse.json({ ok: true, title: c.title });
  } catch (err) {
    return errorResponse(err);
  }
}
