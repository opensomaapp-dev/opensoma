import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PART_BYTES, attachmentsPrompt, claimAttachments, getAttachment, imagePaths, receivePart, safeName } from "../src/run/attachments.mjs";
import { addToolMessage, createToolChat, deleteToolChat, listToolChats, runToolChat } from "../src/run/tool-chat.mjs";

/** Sube un archivo en partes, como lo hacen el panel y el celular. */
function upload(root, name, buf, tipo) {
  const partes = Math.max(1, Math.ceil(buf.length / PART_BYTES));
  let id;
  let r;
  for (let i = 0; i < partes; i++) {
    r = receivePart(root, { id, nombre: name, tipo, bytes: buf.length, parte: i, partes, datos: buf.subarray(i * PART_BYTES, (i + 1) * PART_BYTES).toString("base64") });
    id = r.id;
  }
  return r;
}

test("adjuntos: se suben en partes, con nombre seguro y límites", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-adj-"));
  try {
    const big = Buffer.alloc(PART_BYTES * 2 + 1234, 7);
    const r = upload(root, "..\..\captura error.png", big, "image/png");
    assert.equal(r.completo, true);
    assert.equal(r.nombre, "captura error.png", "sin rutas");
    const a = getAttachment(root, r.id);
    assert.equal(readFileSync(a.ruta).length, big.length);
    assert.ok(a.ruta.startsWith(join(root, ".opensoma", "adjuntos")));

    // Partes fuera de orden o archivo demasiado grande
    const first = receivePart(root, { nombre: "x.txt", bytes: PART_BYTES + 1, parte: 0, partes: 2, datos: Buffer.alloc(PART_BYTES).toString("base64") });
    assert.equal(first.completo, false);
    assert.throws(() => receivePart(root, { id: first.id, nombre: "x.txt", bytes: PART_BYTES + 1, parte: 0, partes: 2, datos: "" }), /se esperaba la 2/);
    assert.throws(() => receivePart(root, { nombre: "g.zip", bytes: 21 * 1024 * 1024, parte: 0, partes: 42, datos: "" }), /más de 20 MB/);
    assert.equal(getAttachment(root, first.id), null, "incompleto: no se puede usar");
    assert.throws(() => claimAttachments(root, [first.id]), /no terminó de subirse/);
    assert.throws(() => claimAttachments(root, ["a", "b", "c", "d", "e", "f"]), /Hasta 5/);
    assert.equal(safeName("C:/x/../informe<final>.pdf"), "informe_final_.pdf");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("adjuntos en el chat: van en el mensaje, el agente recibe las rutas y Codex las imágenes", async () => {
  const root = mkdtempSync(join(tmpdir(), "osm-adj-"));
  try {
    const img = upload(root, "pantalla.png", Buffer.from("PNG falso"), "image/png");
    const pdf = upload(root, "presupuesto.pdf", Buffer.from("%PDF-1.4"), "application/pdf");
    const id = createToolChat(root, "codex");
    const chat = addToolMessage(root, id, "", [img.id, pdf.id]);
    assert.deepEqual(chat.messages[0].adjuntos.map((a) => a.nombre), ["pantalla.png", "presupuesto.pdf"]);
    assert.equal(chat.messages[0].adjuntos[0].ruta, undefined, "la ruta no se guarda en el mensaje");

    const steps = [];
    await runToolChat(root, id, { runStep: async (s) => (steps.push(s), { ok: true, text: "Veo el error.", costUsd: 0, durationMs: 1 }) });
    assert.match(steps[0].prompt, /Archivos que adjuntó la persona[\s\S]*pantalla\.png \(imagen[\s\S]*presupuesto\.pdf \(application\/pdf/);
    assert.match(steps[0].prompt, /sin texto: mirá los archivos/);
    assert.deepEqual(steps[0].images, [getAttachment(root, img.id).ruta], "solo las imágenes");
    assert.equal(imagePaths(root, chat.messages[0].adjuntos).length, 1);
    assert.equal(attachmentsPrompt(root, []), "");

    // Se marcaron como usados (la limpieza no los borra) y siguen ahí
    assert.ok(existsSync(getAttachment(root, pdf.id).ruta));
    assert.match(readFileSync(join(root, ".opensoma", "adjuntos", pdf.id, "meta.json"), "utf8"), /"usado":true/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("eliminar un chat: se van la conversación y sus adjuntos; si está respondiendo, hay que esperar", () => {
  const root = mkdtempSync(join(tmpdir(), "osm-adj-"));
  try {
    const img = upload(root, "a.png", Buffer.from("x"), "image/png");
    const otro = upload(root, "b.png", Buffer.from("y"), "image/png");
    const id = createToolChat(root, "claude-code");
    addToolMessage(root, id, "mirá", [img.id]);
    deleteToolChat(root, id);
    assert.deepEqual(listToolChats(root), []);
    assert.equal(getAttachment(root, img.id), null, "su adjunto se borró");
    assert.ok(getAttachment(root, otro.id), "los de otros mensajes quedan");
    assert.throws(() => deleteToolChat(root, id), /No existe/);

    // Respondiendo (proceso vivo): no se puede
    const w = createToolChat(root, "codex");
    addToolMessage(root, w, "hola");
    const f = join(root, ".opensoma", "chats", w, "conversacion.json");
    writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), status: "trabajando", pid: process.pid }));
    assert.throws(() => deleteToolChat(root, w), /esperá a que termine/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
