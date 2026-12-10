// Una propuesta que repite lo que el backlog ya tiene (`lib/plan-repeats.ts`): dos PCs que planifican el mismo pedido.
import { test } from "node:test";
import assert from "node:assert/strict";
import { codeOf, planRepeats } from "../plan-repeats.ts";

// Como pasó de verdad: la segunda PC redactó las mismas historias con otras palabras
const BACKLOG = [
  { id: "P-1", title: "H0.1 — Plataforma de Eventos (Kafka)", status: "doing" },
  { id: "P-2", title: "H0 — Gateway WhatsApp (Twilio)", status: "todo" },
  { id: "P-4", title: "H1 — Servicio de Usuarios", status: "doing" },
  { id: "P-14", title: "QA — Pruebas de punta a punta del canal", status: "todo" },
];

test("el código con el que empieza un título", () => {
  assert.equal(codeOf("H0.1 — Plataforma de Eventos (Kafka)"), "h0.1");
  assert.equal(codeOf("E2E - Runtime local"), "e2e");
  assert.equal(codeOf("QA: pruebas"), "qa");
  // Sin código: una frase, o un separador sin nada antes
  assert.equal(codeOf("Servicio de usuarios: alta y consulta"), null);
  assert.equal(codeOf("Armar el carrito de compras"), null);
});

test("las mismas historias redactadas distinto se reconocen por su código, y se dice cuál es cada una", () => {
  const r = planRepeats(
    [
      { key: "h01", title: "H0.1 — La plataforma de eventos (Kafka) funciona y sus contratos de eventos están publicados" },
      { key: "h1", title: "H1 — Se puede dar de alta, consultar, actualizar y cambiar de estado a un cliente del banco" },
      { key: "qa", title: "QA — El canal está probado de punta a punta y hay un veredicto" },
      { key: "h10", title: "H10 — Reportes para el área de riesgos" },
    ],
    BACKLOG,
  );
  assert.equal(r.open, 4);
  assert.deepEqual(r.repeats.map((x) => [x.key, x.id]), [["h01", "P-1"], ["h1", "P-4"], ["qa", "P-14"]]);
});

test("el mismo título, aunque cambien mayúsculas y acentos; y un código no se confunde con otro que empieza igual", () => {
  const r = planRepeats([{ key: "a", title: "gateway whatsapp (twilio)" }, { key: "b", title: "H0.11 — Otra cosa" }], [{ id: "P-9", title: "Gateway WhatsApp (Twilio)", status: "todo" }, ...BACKLOG]);
  assert.deepEqual(r.repeats.map((x) => [x.key, x.id]), [["a", "P-9"]]);
});

test("lo terminado no cuenta: repetir un trabajo hecho es un pedido nuevo; y con el backlog vacío no hay nada que avisar", () => {
  assert.deepEqual(planRepeats([{ key: "a", title: "H1 — Servicio de Usuarios" }], [{ id: "P-4", title: "H1 — Servicio de Usuarios", status: "done" }]), { open: 0, repeats: [] });
  assert.deepEqual(planRepeats([{ key: "a", title: "H1 — Servicio de Usuarios" }], []), { open: 0, repeats: [] });
});
