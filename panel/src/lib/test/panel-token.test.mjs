// La credencial de la API del panel (`lib/panel-token.ts`): se lee una vez y se saca del entorno.
import { test } from "node:test";
import assert from "node:assert/strict";

test("la credencial se lee una sola vez y deja de estar en el entorno (no la heredan las sesiones que lanza el panel)", async () => {
  process.env.OPENSOMA_PANEL_TOKEN = "t".repeat(64);
  const { panelToken } = await import("../panel-token.ts");
  assert.equal(panelToken(), "t".repeat(64));
  assert.equal(process.env.OPENSOMA_PANEL_TOKEN, undefined, "ya no está en el entorno");
  assert.equal(panelToken(), "t".repeat(64), "se sigue pudiendo pedir");
  // Aunque algo la vuelva a poner en el entorno, vale la del arranque
  process.env.OPENSOMA_PANEL_TOKEN = "otra";
  assert.equal(panelToken(), "t".repeat(64));
  delete process.env.OPENSOMA_PANEL_TOKEN;
});
