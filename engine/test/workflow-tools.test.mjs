import { test } from "node:test";
import assert from "node:assert/strict";
import { migrateLegacyMcpServers } from "../src/lib/workflow-tools.mjs";

test("mueve mcp.servers.<nombre> al formato de OpenCode", () => {
  const mcp = {
    servers: {
      backlog: { type: "local", command: ["backlog", "mcp", "start"], cwd: ".", disabled: false },
      otro: { type: "local", command: ["x"], disabled: true },
    },
  };
  migrateLegacyMcpServers(mcp);
  assert.deepEqual(mcp, {
    backlog: { type: "local", command: ["backlog", "mcp", "start"], enabled: true },
    otro: { type: "local", command: ["x"], enabled: false },
  });
});

test("no pisa un server que ya está en el formato nuevo", () => {
  const mcp = {
    backlog: { type: "local", command: ["nuevo"], enabled: true },
    servers: { backlog: { type: "local", command: ["viejo"], disabled: false } },
  };
  migrateLegacyMcpServers(mcp);
  assert.deepEqual(mcp, { backlog: { type: "local", command: ["nuevo"], enabled: true } });
});

test("respeta un server que se llama literalmente 'servers'", () => {
  const mcp = { servers: { type: "remote", url: "https://example.com/mcp" } };
  migrateLegacyMcpServers(mcp);
  assert.deepEqual(mcp, { servers: { type: "remote", url: "https://example.com/mcp" } });
});
