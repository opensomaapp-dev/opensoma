import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanAnswer, isInternalActivity } from "../src/run/activity-filter.mjs";

test("actividad interna: leer las instrucciones del paso no se muestra; el trabajo real sí", () => {
  const pf = String.raw`C:\proy\.opensoma\chats\315acf204b\.pasos\001\prompt.md`;
  assert.equal(isInternalActivity("Voy a leer el prompt del paso y seguirlo al pie de la letra.", pf), true);
  assert.equal(isInternalActivity(String.raw`read .opensoma\chats\315acf204b\.pasos\001\prompt.md`, pf), true);
  assert.equal(isInternalActivity(`Read ${pf}`, pf), true);
  assert.equal(isInternalActivity("Leo las instrucciones que me pasaron", null), true);
  assert.equal(isInternalActivity("read src/main/java/App.java", pf), false);
  assert.equal(isInternalActivity("Voy a revisar el controlador de usuarios", pf), false);
  assert.equal(isInternalActivity("Edité prompt-builder.ts para agregar el idioma", pf), false);
});

test("respuesta: se sacan los renglones del principio que solo cuentan que va a leer las instrucciones", () => {
  assert.equal(cleanAnswer("Voy a leer el prompt del paso y seguirlo al pie de la letra.\n\n¡Hola! Todo bien, ¿en qué te ayudo?"), "¡Hola! Todo bien, ¿en qué te ayudo?");
  assert.equal(cleanAnswer("Arranca la aplicación Spring Boot."), "Arranca la aplicación Spring Boot.");
  assert.equal(cleanAnswer("Voy a leer el prompt del paso."), "Voy a leer el prompt del paso.", "si es lo único, queda");
});
