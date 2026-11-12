import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyOpencodeMergePatch,
  applyPackMarker,
  applyTrainingBindings,
  normalizePackBindings,
} from "../src/lib/pack-merge.mjs";

const now = new Date("2026-09-26T12:00:00Z");

test("instalar un segundo pack conserva los bindings de agentes que no toca", () => {
  let doc = applyTrainingBindings(null, {
    packName: "java",
    source: "C:/packs/java.zip",
    bindings: { planner: { skills: ["java-arch"], rules: [] }, "feature-executor": { skills: ["java-dev"], rules: [] } },
    now,
  });
  doc = applyTrainingBindings(doc, {
    packName: "testing",
    source: "C:/packs/testing.zip",
    bindings: { "test-generator": { skills: ["junit"], rules: [] }, planner: { skills: ["test-plan"], rules: [] } },
    now,
  });
  assert.equal(doc.activePack, "testing");
  assert.deepEqual(doc.active["feature-executor"], { pack: "java", skills: ["java-dev"], rules: [] });
  assert.deepEqual(doc.active.planner, { pack: "testing", skills: ["test-plan"], rules: [] });
  assert.deepEqual(Object.keys(doc.packs).sort(), ["java", "testing"]);
  assert.equal(doc.packs.java.path, "C:/packs/java.zip");
});

test("agent-bindings sin skills se rechaza con un mensaje claro", () => {
  assert.throws(
    () => normalizePackBindings({ bindings: { planner: { skills: [] } } }),
    /"planner" necesita al menos una skill/,
  );
  assert.throws(() => normalizePackBindings({}), /falta el objeto "bindings"/);
});

test("opencode.merge.json no pisa agentes existentes salvo con force", () => {
  const target = { agent: { reviewer: { model: "a" }, build: { permission: { task: {} } } } };
  const patch = {
    instructionsAdd: ["rules/java.md"],
    agentsAdd: { reviewer: { model: "b" }, nuevo: { model: "c" } },
    buildTaskAllow: ["nuevo"],
  };
  const soft = applyOpencodeMergePatch(target, patch);
  assert.equal(soft.agent.reviewer.model, "a");
  assert.equal(soft.agent.nuevo.model, "c");
  assert.equal(soft.agent.build.permission.task.nuevo, "allow");
  assert.deepEqual(soft.instructions, ["rules/java.md"]);
  assert.equal(target.agent.nuevo, undefined, "no debe mutar el original");

  const forced = applyOpencodeMergePatch(target, patch, { force: true });
  assert.equal(forced.agent.reviewer.model, "b");
});

test("el marker reemplaza el pack reinstalado en vez de duplicarlo", () => {
  let m = applyPackMarker(null, { name: "java", source: "a.zip", now });
  m = applyPackMarker(m, { name: "java", source: "b.zip", now });
  assert.equal(m.trainingPacks.length, 1);
  assert.equal(m.trainingPacks[0].path, "b.zip");
});
