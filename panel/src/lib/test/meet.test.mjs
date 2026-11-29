// Meet: el estado de una llamada entre dos oficinas (`lib/meet/state.ts`), sin pantalla ni red.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MEET_FILE_CHUNK, MEET_IDLE, meetFileProblem, meetReduce } from "../meet/state.ts";

const B = { pc: "pcb0001", name: "PC-B", label: "Backend (PC-B)", hue: 135 };
const C = { pc: "pcc0001", name: "PC-C", label: "QA (PC-C)", hue: 20 };
const at = "2026-11-22T10:00:00.000Z";
/** Aplica varios eventos y junta lo que hay que mandar. */
const play = (state, ...events) => {
  const sent = [];
  for (const ev of events) {
    const [next, out] = meetReduce(state, ev);
    state = next;
    sent.push(...out);
  }
  return [state, sent];
};

test("llamar: suena allá, atienden, se escriben y se mandan mensajes de voz; cortar termina la llamada y se le avisa a la otra PC", () => {
  let [s, sent] = play(MEET_IDLE, { type: "dial", id: "m-1", peer: B });
  assert.deepEqual([s.call.dir, s.call.stage, s.call.label], ["out", "ringing", "Backend (PC-B)"]);
  assert.deepEqual(sent, [{ pc: "pcb0001", wire: { tipo: "ring", llamada: "m-1" } }]);
  // No se puede escribir hasta que atienden
  [s, sent] = play(s, { type: "say", msg: "a", text: "hola", at });
  assert.deepEqual([s.call.messages.length, sent.length], [0, 0]);
  // Atienden: recién ahí
  [s] = play(s, { type: "remote", peer: B, wire: { tipo: "accept", llamada: "m-1" }, at });
  assert.equal(s.call.stage, "live");
  [s, sent] = play(s, { type: "say", msg: "a", text: "  ¿Cómo vienen?  ", at });
  assert.deepEqual(sent, [{ pc: "pcb0001", wire: { tipo: "say", llamada: "m-1", texto: "¿Cómo vienen?" }, msg: "a" }]);
  assert.deepEqual([s.call.messages[0].text, s.call.messages[0].pending], ["¿Cómo vienen?", true]);
  [s] = play(s, { type: "sent", msg: "a", ok: true });
  assert.deepEqual([s.call.messages[0].pending, s.call.messages[0].failed], [false, false]);
  // Contestan con texto, con un mensaje de voz y con una respuesta que dio su Vos solo
  [s] = play(
    s,
    { type: "remote", peer: B, wire: { tipo: "say", llamada: "m-1", texto: "Vamos bien" }, at },
    { type: "remote", peer: B, wire: { tipo: "voice", llamada: "m-1", audio: "AAAA", mime: "audio/webm;codecs=opus", segundos: 4.2 }, at },
    { type: "remote", peer: B, wire: { tipo: "auto", llamada: "m-1", texto: "3 de 5 frentes terminados" }, at },
  );
  assert.deepEqual(s.call.messages.slice(1).map((m) => [m.mine, m.text ?? null, m.audio?.src ?? null, Boolean(m.auto)]), [
    [false, "Vamos bien", null, false],
    [false, null, "data:audio/webm;codecs=opus;base64,AAAA", false],
    [false, "3 de 5 frentes terminados", null, true],
  ]);
  // Un mensaje de voz propio; si no sale, queda marcado
  [s, sent] = play(s, { type: "voice", msg: "v", audio: "BBBB", mime: "audio/webm", seconds: 7, at });
  assert.deepEqual([sent[0].wire.tipo, sent[0].wire.segundos, s.call.messages.at(-1).audio.seconds], ["voice", 7, 7]);
  [s] = play(s, { type: "sent", msg: "v", ok: false });
  assert.equal(s.call.messages.at(-1).failed, true);
  // Cortar
  [s, sent] = play(s, { type: "hangup" });
  assert.deepEqual([s.call, s.ended.why, sent], [null, "me", [{ pc: "pcb0001", wire: { tipo: "end", llamada: "m-1" } }]]);
});

test("te llaman: suena con el aspecto de quien llama; atender avisa, cortar avisa que intente más tarde, y la otra PC puede cortar", () => {
  let [s, sent] = play(MEET_IDLE, { type: "remote", peer: B, wire: { tipo: "ring", llamada: "m-2", aspecto: { hair: "corto" } }, at });
  assert.deepEqual([s.call.dir, s.call.stage, s.call.look, sent.length], ["in", "ringing", { hair: "corto" }, 0]);
  // El mismo timbre repetido no cambia nada
  assert.deepEqual(meetReduce(s, { type: "remote", peer: B, wire: { tipo: "ring", llamada: "m-2" }, at })[1], []);
  // Otra oficina llama mientras tanto: se le contesta sola que intente más tarde, y la que suena sigue
  let busy;
  [s, busy] = play(s, { type: "remote", peer: C, wire: { tipo: "ring", llamada: "m-3" }, at });
  assert.deepEqual([s.call.id, busy], ["m-2", [{ pc: "pcc0001", wire: { tipo: "busy", llamada: "m-3" } }]]);
  // Un mensaje de otra PC que no es la de la llamada no entra
  [s] = play(s, { type: "remote", peer: C, wire: { tipo: "say", llamada: "m-2", texto: "colado" }, at });
  assert.equal(s.call.messages.length, 0);
  // Atender
  [s, sent] = play(s, { type: "accept" });
  assert.deepEqual([s.call.stage, sent], ["live", [{ pc: "pcb0001", wire: { tipo: "accept", llamada: "m-2" } }]]);
  // La otra oficina corta
  [s] = play(s, { type: "remote", peer: B, wire: { tipo: "end", llamada: "m-2" }, at });
  assert.deepEqual([s.call, s.ended.why], [null, "them"]);
  // No atender
  [s, sent] = play(MEET_IDLE, { type: "remote", peer: B, wire: { tipo: "ring", llamada: "m-4" }, at }, { type: "decline" });
  assert.deepEqual([s.call, sent], [null, [{ pc: "pcb0001", wire: { tipo: "busy", llamada: "m-4" } }]]);
  // Quien llamaba corta mientras suena: acá queda como llamada sin atender
  [s] = play(MEET_IDLE, { type: "remote", peer: B, wire: { tipo: "ring", llamada: "m-5" }, at }, { type: "remote", peer: B, wire: { tipo: "end", llamada: "m-5" }, at });
  assert.deepEqual([s.call, s.ended.why], [null, "missed"]);
});

test("no atienden, no pueden o no se llega: la llamada termina con su motivo, y si llamabas vos allá deja de sonar", () => {
  let [s, sent] = play(MEET_IDLE, { type: "dial", id: "m-6", peer: B }, { type: "remote", peer: B, wire: { tipo: "busy", llamada: "m-6" }, at });
  assert.deepEqual([s.call, s.ended.why], [null, "busy"]);
  [s, sent] = play(MEET_IDLE, { type: "dial", id: "m-7", peer: B });
  [s, sent] = play(s, { type: "lost", why: "missed" });
  assert.deepEqual([s.ended.why, sent], ["missed", [{ pc: "pcb0001", wire: { tipo: "end", llamada: "m-7" } }]]);
  [s, sent] = play(MEET_IDLE, { type: "dial", id: "m-8", peer: B });
  [s, sent] = play(s, { type: "lost", why: "unreachable", detail: "La PC no está conectada" });
  assert.deepEqual([s.ended.why, s.ended.detail, sent], ["unreachable", "La PC no está conectada", []]);
  // Si te escriben antes de que llegue el «atendí», es que atendieron
  [s] = play(MEET_IDLE, { type: "dial", id: "m-9", peer: B }, { type: "remote", peer: B, wire: { tipo: "say", llamada: "m-9", texto: "hola" }, at });
  assert.deepEqual([s.call.stage, s.call.messages[0].text], ["live", "hola"]);
  // Con una llamada en curso no se empieza otra, y sin llamada nada de esto hace algo
  assert.deepEqual(meetReduce(s, { type: "dial", id: "m-10", peer: C })[1], []);
  for (const ev of [{ type: "accept" }, { type: "decline" }, { type: "hangup" }, { type: "say", msg: "x", text: "hola", at }, { type: "lost", why: "missed" }]) assert.deepEqual(meetReduce(MEET_IDLE, ev), [MEET_IDLE, []]);
});

test("atiende el Vos de la oficina: sus respuestas viajan como «auto» hasta que la persona escribe y sigue ella", () => {
  let [s, sent] = play(MEET_IDLE, { type: "remote", peer: B, wire: { tipo: "ring", llamada: "m-20" }, at }, { type: "accept", auto: true });
  assert.deepEqual([s.call.stage, s.call.auto, sent.at(-1).wire.tipo], ["live", true, "accept"]);
  [s, sent] = play(s, { type: "auto", msg: "a1", text: "  Hola, soy el Vos de PC-A.  ", at });
  assert.deepEqual(sent, [{ pc: "pcb0001", wire: { tipo: "auto", llamada: "m-20", texto: "Hola, soy el Vos de PC-A." }, msg: "a1" }]);
  assert.deepEqual([s.call.messages[0].mine, s.call.messages[0].auto, s.call.messages[0].pending], [true, true, true]);
  // La persona llega y escribe: desde ahí contesta ella
  [s, sent] = play(s, { type: "say", msg: "p1", text: "Ya estoy, decime", at });
  assert.deepEqual([s.call.auto, sent[0].wire.tipo, Boolean(s.call.messages.at(-1).auto)], [false, "say", false]);
  // Una respuesta muy larga del Vos se recorta a lo que entra por la línea, y sin llamada en curso no se manda nada
  [s, sent] = play(s, { type: "auto", msg: "a2", text: "x".repeat(3000), at });
  assert.equal(sent[0].wire.texto.length, 1900);
  assert.deepEqual(meetReduce(MEET_IDLE, { type: "auto", msg: "a3", text: "hola", at }), [MEET_IDLE, []]);
});

test("la otra oficina está escribiendo o grabando: se ve en la charla hasta que llega su mensaje, avisa que dejó, o pasa un rato", () => {
  let [s] = play(MEET_IDLE, { type: "dial", id: "m-30", peer: B });
  // (mientras suena no hay charla donde mostrarlo)
  [s] = play(s, { type: "remote", peer: B, wire: { tipo: "typing", llamada: "m-30" }, at });
  assert.equal(s.call.peerDoing ?? null, null);
  [s] = play(s, { type: "remote", peer: B, wire: { tipo: "accept", llamada: "m-30" }, at }, { type: "remote", peer: B, wire: { tipo: "typing", llamada: "m-30" }, at });
  assert.equal(s.call.peerDoing, "typing");
  // Llegó lo que escribía
  [s] = play(s, { type: "remote", peer: B, wire: { tipo: "say", llamada: "m-30", texto: "hola" }, at });
  assert.deepEqual([s.call.peerDoing, s.call.messages.length], [null, 1]);
  // Graba un mensaje de voz y lo descarta
  [s] = play(s, { type: "remote", peer: B, wire: { tipo: "recording", llamada: "m-30" }, at });
  assert.equal(s.call.peerDoing, "recording");
  [s] = play(s, { type: "remote", peer: B, wire: { tipo: "idle", llamada: "m-30" }, at });
  assert.equal(s.call.peerDoing, null);
  // Escribe y no avisa más (se le cortó la conexión): a los segundos se da por terminado
  let sent;
  [s, sent] = play(s, { type: "remote", peer: B, wire: { tipo: "typing", llamada: "m-30" }, at }, { type: "peerIdle" });
  assert.deepEqual([s.call.peerDoing, sent.length], [null, 0]);
  // El aviso de otra PC, o de otra llamada, no cuenta
  [s] = play(s, { type: "remote", peer: C, wire: { tipo: "typing", llamada: "m-30" }, at }, { type: "remote", peer: B, wire: { tipo: "typing", llamada: "m-99" }, at });
  assert.equal(s.call.peerDoing, null);
});

test("mandar un archivo: viaja en pedazos, del otro lado se arma (lleguen en el orden que lleguen) y queda listo para guardar", () => {
  const data = "A".repeat(MEET_FILE_CHUNK * 2 + 10);
  let [a] = play(MEET_IDLE, { type: "dial", id: "m-40", peer: B }, { type: "remote", peer: B, wire: { tipo: "accept", llamada: "m-40" }, at });
  let sent;
  [a, sent] = play(a, { type: "file", msg: "m-arch01", name: "contrato-api.yaml", size: 370_000, data, at });
  // Tres pedazos, cada uno con de cuál archivo es; solo el último avisa que salió entero
  assert.deepEqual(sent.map((o) => [o.wire.tipo, o.wire.archivo, o.wire.parte, o.wire.partes, o.wire.datos.length, o.msg ?? null]), [
    ["file", "m-arch01", 0, 3, MEET_FILE_CHUNK, null],
    ["file", "m-arch01", 1, 3, MEET_FILE_CHUNK, null],
    ["file", "m-arch01", 2, 3, 10, "m-arch01"],
  ]);
  assert.deepEqual([a.call.messages[0].mine, a.call.messages[0].file.name, a.call.messages[0].pending], [true, "contrato-api.yaml", true]);
  [a] = play(a, { type: "sent", msg: "m-arch01", ok: true });
  assert.equal(a.call.messages[0].pending, false);
  // Del otro lado (la PC-B recibe de la PC-A): los pedazos llegan desordenados y uno repetido
  const A = { pc: "pca0001", name: "PC-A", label: "Programa (PC-A)", hue: 200 };
  let [b] = play(MEET_IDLE, { type: "remote", peer: A, wire: { tipo: "ring", llamada: "m-40" }, at }, { type: "accept" });
  const wires = sent.map((o) => o.wire);
  [b] = play(b, { type: "remote", peer: A, wire: wires[2], at }, { type: "remote", peer: A, wire: wires[0], at });
  assert.deepEqual([b.call.messages.length, b.call.messages[0].file.data ?? null, b.call.messages[0].file.parts.filter(Boolean).length], [1, null, 2]);
  [b] = play(b, { type: "remote", peer: A, wire: wires[1], at }, { type: "remote", peer: A, wire: wires[1], at });
  assert.deepEqual([b.call.messages.length, b.call.messages[0].mine, b.call.messages[0].file.name, b.call.messages[0].file.data === data, b.call.messages[0].file.parts ?? null], [1, false, "contrato-api.yaml", true, null]);
  // Lo que no es un documento, o pesa de más, ni sale ni entra
  assert.deepEqual([meetFileProblem("contrato.yaml", 100), meetFileProblem("virus.exe", 100), meetFileProblem("../contrato.yaml", 100), meetFileProblem("a/b.json", 100), meetFileProblem("grande.pdf", 5 * 1024 * 1024)], [null, "type", "type", "type", "size"]);
  [a, sent] = play(a, { type: "file", msg: "m-arch02", name: "virus.exe", size: 10, data: "QUJD", at });
  assert.deepEqual([sent.length, a.call.messages.length], [0, 1]);
  [b] = play(b, { type: "remote", peer: A, wire: { ...wires[0], archivo: "m-arch03", nombre: "pagina.html", partes: 1 }, at });
  assert.equal(b.call.messages.length, 1);
});
