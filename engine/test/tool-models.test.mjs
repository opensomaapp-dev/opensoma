import { test } from "node:test";
import assert from "node:assert/strict";
import { parseClaudeHelp, parseCursor } from "../src/lib/tool-models.mjs";

test("lee los alias de modelo de la ayuda de Claude Code", () => {
  const help = `  --model <model>                       Model for the current session. Provide
                                        an alias for the latest model (e.g.
                                        'fable', 'opus', or 'sonnet') or a
                                        model's full name (e.g.
                                        'claude-fable-5').
  -n, --name <name>                     Set a display name ('no-es-modelo')`;
  assert.deepEqual(parseClaudeHelp(help), { aliases: ["fable", "opus", "sonnet"], full: ["claude-fable-5"] });
  assert.deepEqual(parseClaudeHelp("sin nada"), { aliases: [], full: [] });
});

test("lee la lista de modelos de Cursor en sus formatos habituales", () => {
  const out = "Available models\n\nauto - Auto\ngpt-5 - GPT-5\nsonnet-4.5  Claude Sonnet 4.5 (current)\n* opus-4.1 - Claude Opus 4.1\n\nTip: use --model <id>\n";
  assert.deepEqual(
    parseCursor(out).map((m) => m.id),
    ["gpt-5", "sonnet-4.5", "opus-4.1"],
  );
  assert.equal(parseCursor(out)[1].label, "sonnet-4.5 — Claude Sonnet 4.5");
});
