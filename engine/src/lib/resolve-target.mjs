import { existsSync, mkdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Project target = directory where the user is running the command (cwd).
 * Optional explicit path only if the caller passes one (TUI/tests); default = cwd.
 */
export function resolveProjectTarget(explicitPath) {
  const targetDir = resolve(explicitPath && explicitPath !== "." ? explicitPath : process.cwd());

  if (!existsSync(targetDir)) {
    mkdirSync(targetDir, { recursive: true });
  }
  if (!statSync(targetDir).isDirectory()) {
    throw new Error(`Target is not a directory: ${targetDir}`);
  }

  return targetDir;
}
