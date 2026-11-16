// Las herramientas sin cupo de esta PC, como se las cuenta a las otras PCs y al celular (`lib/quota.cjs`).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { outOfQuota } = require("../lib/quota.cjs");

test("sin cupo: solo las herramientas que siguen agotadas, con hasta cuándo; un archivo roto o ausente no rompe nada", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "opensoma-cupo-"));
  const was = process.env.OPENSOMA_HOME;
  process.env.OPENSOMA_HOME = home;
  try {
    const now = Date.parse("2026-11-16T15:00:00Z");
    assert.deepEqual(outOfQuota(now), {}, "sin archivo");
    fs.writeFileSync(
      path.join(home, "limits.json"),
      JSON.stringify({
        codex: { until: now + 3_600_000, message: "usage limit" },
        cursor: { until: now - 1000, message: "ya se renovó" },
        // Un solo modelo agotado: la herramienta sigue con otros
        "opencode@openrouter/x": { until: now + 3_600_000 },
        kiro: { until: "mañana" },
        "../raro": { until: now + 1000 },
      }),
    );
    assert.deepEqual(outOfQuota(now), { codex: now + 3_600_000 });
    fs.writeFileSync(path.join(home, "limits.json"), "{ roto");
    assert.deepEqual(outOfQuota(now), {});
  } finally {
    if (was === undefined) delete process.env.OPENSOMA_HOME;
    else process.env.OPENSOMA_HOME = was;
    fs.rmSync(home, { recursive: true, force: true });
  }
});
