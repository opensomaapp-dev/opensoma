// Pruebas del script que limpia el arte de Qwen (art/clean.mjs), con imágenes inventadas en memoria.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALTO_ROBOT, CELDA, ESCALA, PIEZAS, area, caja, hoja, pieza, quieto, quitarFondo, reducir, sillonOcupado, sillonPorPoses, sinMarca, CELDA_SILLON, medirCabeza, sillonAEscala, nucleo, nucleosDe, armarFila, proporcionar, CELDA_ROBOT, cuadrosAlineados } from "../art/clean.mjs";

/** Imagen de w × h pintada de magenta, con rectángulos de colores encima. */
function fake(w, h, rects = []) {
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < data.length; i += 4) data.set([255, 0, 255, 255], i);
  for (const [x0, y0, rw, rh, rgb] of rects)
    for (let y = y0; y < y0 + rh; y++) for (let x = x0; x < x0 + rw; x++) data.set([...rgb, 255], (y * w + x) * 4);
  return { w, h, data };
}
const alpha = (im, x, y) => im.data[(y * im.w + x) * 4 + 3];

test("quita el fondo magenta y encuentra lo dibujado", () => {
  const im = quitarFondo(fake(100, 80, [[20, 10, 30, 40, [139, 87, 52]]]));
  assert.equal(alpha(im, 0, 0), 0);
  assert.equal(alpha(im, 25, 20), 255);
  assert.deepEqual(caja(im), { x: 20, y: 10, w: 30, h: 40 });
});

test("reducir deja cada píxel opaco o transparente", () => {
  const im = reducir(quitarFondo(fake(400, 200, [[10, 10, 190, 180, [90, 140, 60]]])), 40, 20);
  assert.equal(im.w, 40);
  assert.equal(alpha(im, 5, 5), 255);
  assert.equal(alpha(im, 35, 5), 0);
  for (let i = 3; i < im.data.length; i += 4) assert.ok(im.data[i] === 0 || im.data[i] === 255);
});

test("una pieza queda a su medida, apoyada abajo, aunque Qwen la haga enorme y con margen", () => {
  const [w, h] = PIEZAS.puesto.map((v) => v * ESCALA);
  const out = pieza(quitarFondo(fake(1024, 1024, [[112, 400, 800, 400, [181, 121, 63]]])), "puesto");
  assert.equal(out.w, w);
  assert.equal(out.h, h);
  assert.equal(alpha(out, w / 2, h - 1), 255, "apoyada en el borde de abajo");
});

test("una pieza toda magenta no se usa", () => {
  assert.equal(pieza(quitarFondo(fake(64, 64)), "carga"), null);
});

test("la hoja de un robot se corta en 4 × 5 celdas con los pies abajo", () => {
  // 4 × 5 celdas de 100 × 150 con un "robot" de 40 × 120 en cada una (una más baja, para ver la escala común)
  const rects = [];
  for (let r = 0; r < 5; r++)
    for (let c = 0; c < 4; c++) rects.push([c * 100 + 30, r * 150 + (r === 3 ? 60 : 20), 40, r === 3 ? 80 : 120, [53, 92, 140]]);
  const out = hoja(quitarFondo(fake(400, 750, rects)), 5);
  assert.equal(out.w, 4 * CELDA[0]);
  assert.equal(out.h, 5 * CELDA[1]);
  // Base en la última fila de la celda 0 y el robot de la fila 4 más bajo que la de la fila 1
  const top = (cx, cy) => caja(out, cx * CELDA[0], cy * CELDA[1], CELDA[0], CELDA[1]);
  const a = top(0, 0);
  const b = top(0, 3);
  assert.equal(a.y + a.h, CELDA[1] - 1);
  assert.ok(b.h < a.h, "misma escala para toda la hoja");
  assert.ok(a.h <= ALTO_ROBOT);
});

test("un PNG que ya viene transparente queda igual (no se comen los contornos oscuros)", () => {
  const w = 20;
  const h = 20;
  const data = Buffer.alloc(w * h * 4); // todo transparente y negro
  for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) data.set([11, 15, 31, 255], (y * w + x) * 4);
  const im = quitarFondo({ w, h, data });
  assert.equal(alpha(im, 10, 10), 255);
  assert.equal(alpha(im, 5, 5), 255);
});

test("el fondo rosa (no magenta exacto) se quita, pero no lo coral de adentro rodeado por el contorno", () => {
  const w = 60;
  const h = 60;
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < data.length; i += 4) data.set([224, 64, 160, 255], i);
  const put = (x0, y0, s, rgb) => {
    for (let y = y0; y < y0 + s; y++) for (let x = x0; x < x0 + s; x++) data.set([...rgb, 255], (y * w + x) * 4);
  };
  put(10, 10, 40, [11, 15, 31]); // contorno oscuro
  put(12, 12, 36, [255, 93, 115]); // cuerpo coral
  const im = quitarFondo({ w, h, data });
  assert.equal(alpha(im, 2, 2), 0);
  assert.equal(alpha(im, 30, 30), 255);
  assert.equal(alpha(im, 10, 10), 255);
});

test("el robot base solo (sin animaciones) queda igual en los 4 cuadros de una fila, apoyado abajo", () => {
  const out = quieto(quitarFondo(fake(300, 400, [[100, 50, 100, 300, [230, 230, 240]]])));
  assert.equal(out.w, 4 * CELDA[0]);
  assert.equal(out.h, CELDA[1]);
  const boxes = [0, 1, 2, 3].map((c) => caja(out, c * CELDA[0], 0, CELDA[0], CELDA[1]));
  for (const b of boxes) assert.deepEqual({ y: b.y, w: b.w, h: b.h }, { y: boxes[0].y, w: boxes[0].w, h: boxes[0].h });
  assert.equal(boxes[0].y + boxes[0].h, CELDA[1] - 1);
});

test("una animación dibujada con otro zoom (y con algo alrededor) queda del tamaño del robot base", () => {
  // El base: un cuerpo de 100 × 300 con su fuego abajo. La fila: lo mismo a la mitad (otro zoom de Qwen)
  const base = quieto(quitarFondo(fake(300, 460, [[100, 20, 100, 300, [230, 230, 240]], [140, 320, 20, 60, [60, 200, 240]]])));
  const ref = area(base, 0, 0, CELDA[0], CELDA[1]);
  const rects = [];
  for (let c = 0; c < 4; c++) rects.push([c * 200 + 75, 40, 50, 150, [230, 230, 240]], [c * 200 + 95, 190, 10, 30, [60, 200, 240]]);
  const con = hoja(quitarFondo(fake(800, 400, rects)), 1, ref);
  const a = (im) => area(im, 0, 0, CELDA[0], CELDA[1]);
    assert.ok(Math.abs(a(con) - ref) / ref < 0.25, `con referencia, parecida al base (${a(con)} vs ${ref})`);
  const b = caja(con, 0, 0, CELDA[0], CELDA[1]);
  assert.ok(b.w <= CELDA[0] && b.h <= CELDA[1], "no se sale de su celda");
});

test("el fondo se reconoce aunque una estela o una chispa caiga justo en las esquinas", () => {
  // Fondo rosa, robot en el medio y dos esquinas "pintadas" de cian (la estela del propulsor)
  const im = fake(80, 60, [
    [30, 20, 20, 20, [120, 220, 180]],
    [76, 0, 4, 4, [80, 220, 250]],
    [76, 56, 4, 4, [80, 220, 250]],
  ]);
  quitarFondo(im);
  assert.equal(alpha(im, 2, 2), 0, "el rosa de la esquina libre se fue");
  assert.equal(alpha(im, 40, 30), 255, "el robot queda");
  assert.equal(alpha(im, 40, 50), 0, "el rosa de abajo también se fue");
});

test("el sillón con Vos: el sillón sale del ancho del vacío y centrado por el sillón, aunque el brazo sobresalga", () => {
  // 4 cuadros de 400 × 400: el sillón (una franja ancha abajo) y la persona encima, con un brazo hacia la izquierda
  const rects = [];
  for (let c = 0; c < 4; c++) {
    const x = c * 400;
    rects.push([x + 100, x === 0 ? 300 : 300, 200, 60, [90, 40, 160]]); // el sillón
    rects.push([x + 160, 150, 80, 150, [30, 40, 120]]); // la persona
    rects.push([x + 60, 200, 100, 20, [30, 40, 120]]); // el brazo con la taza, a la izquierda
  }
  const frames = sillonOcupado(quitarFondo(fake(1600, 400, rects)), 128, [192, 160]);
  assert.equal(frames.length, 4);
  for (const f of frames) {
    // La franja de abajo (el sillón) mide 128 y queda centrada en la celda
    const bottom = caja(f, 0, 140, f.w, 20);
    assert.ok(Math.abs(bottom.w - 128) <= 2, `ancho del sillón ${bottom.w}`);
    assert.ok(Math.abs(bottom.x + bottom.w / 2 - 96) <= 2, "centrado por el sillón");
    // Apoyado abajo
    assert.equal(caja(f).y + caja(f).h, 160);
  }
});

test("la marca de agua grande (partida en letras) se borra; un fuego angosto pegado abajo del robot, no", () => {
  const letras = [];
  for (let i = 0; i < 6; i++) letras.push([40 + i * 45, 370, 30, 20, [240, 200, 230]]);
  const conMarca = sinMarca(quitarFondo(fake(400, 400, [[150, 50, 100, 250, [30, 40, 120]], ...letras])));
  assert.equal(caja(conMarca).h, 250, "solo queda el personaje");
  const conFuego = sinMarca(quitarFondo(fake(400, 400, [[150, 50, 100, 250, [30, 40, 120]], [190, 308, 20, 50, [255, 140, 30]]])));
  assert.ok(caja(conFuego).h > 300, "el fuego queda");
});

test("el sillón con Vos por poses: cada pose (editada sobre el sillón vacío) cae justo donde va el sillón vacío", () => {
  const sofa = [300, 600, 1000, 300, [40, 40, 70]];
  const vacio = quitarFondo(fake(1600, 1200, [sofa]));
  const pose = quitarFondo(fake(1600, 1200, [sofa, [500, 250, 250, 450, [30, 60, 160]]])); // la persona, sobre el asiento
  const celda = CELDA_SILLON.map((v) => v * ESCALA);
  const [frame] = sillonPorPoses([pose], vacio, 0, celda);
  // Donde queda el sillón en su pieza, corrido a la celda (la pieza va centrada y apoyada abajo en la celda)
  const p = caja(pieza(vacio, "sofa"));
  const [pw, ph] = PIEZAS.sofa.map((v) => v * ESCALA);
  const dx = Math.floor((celda[0] - pw) / 2);
  const dy = celda[1] - ph;
  const enCelda = caja(frame, 0, p.y + dy, frame.w, p.h);
  assert.ok(Math.abs(enCelda.x - (p.x + dx)) <= 1 && Math.abs(enCelda.w - p.w) <= 2, "el sillón, igual que el vacío");
  assert.ok(caja(frame).y < p.y + dy, "la persona sobresale por arriba del sillón");
});

const PELO = [30, 25, 25];
const PIEL = [240, 190, 150];
const SACO = [30, 50, 140];

test("la cabeza: de la punta del pelo al mentón (la cara es la mancha de piel más grande, no las manos)", () => {
  const im = quitarFondo(fake(300, 400, [[100, 40, 100, 50, PELO], [110, 90, 80, 70, PIEL], [90, 160, 120, 200, SACO], [60, 200, 20, 20, PIEL]]));
  const c = medirCabeza(im);
  assert.equal(c.top, 40);
  assert.equal(c.chin, 159);
  assert.equal(c.h, 120);
  assert.equal(medirCabeza(quitarFondo(fake(100, 100, [[10, 10, 50, 50, SACO]]))), null, "sin cara");
});

test("el sillón a escala de Vos: la cabeza sentado queda del tamaño de la cabeza parado, y el vacío a la misma escala", () => {
  const sofa = [200, 500, 1200, 400, [40, 40, 70]];
  const vacio = quitarFondo(fake(1600, 1000, [sofa]));
  // Vos sentado: cabeza de 200 (pelo 80 + cara 120) sobre el sillón
  const pose = quitarFondo(fake(1600, 1000, [sofa, [800, 300, 160, 80, PELO], [810, 380, 140, 120, PIEL], [780, 500, 200, 250, SACO]]));
  const a = sillonAEscala(vacio, [pose], 40);
  assert.ok(a, "se pudo medir");
  assert.ok(Math.abs(medirCabeza(a.poses[0]).h - 40) <= 2, `la cabeza mide ${medirCabeza(a.poses[0]).h}`);
  assert.equal(a.vacio.w, a.poses[0].w, "el vacío y la pose, de la misma medida");
  assert.equal(a.vacio.h, a.poses[0].h);
  // El sillón queda apoyado abajo y centrado, igual en los dos
  const bv = caja(a.vacio, 0, a.vacio.h - 10, a.vacio.w, 10);
  const bp = caja(a.poses[0], 0, a.poses[0].h - 10, a.poses[0].w, 10);
  assert.deepEqual([bv.x, bv.w], [bp.x, bp.w]);
  assert.equal(sillonAEscala(vacio, [vacio], 40), null, "sin cara, no se puede medir");
});

const ROBOT = [90, 220, 180];
const ESTELA = [150, 220, 255];
/** Un robot inventado: cabeza de 120 × 120, cuerpo más fino debajo y, si se pide, una estela larga y fina a la izquierda. */
const robotFalso = (x, y, estela = false, antena = false) =>
  quitarFondo(fake(800, 600, [[x, y, 120, 120, ROBOT], [x + 30, y + 120, 60, 90, ROBOT], ...(estela ? [[x - 300, y + 150, 300, 30, ESTELA]] : []), ...(antena ? [[x + 56, y - 60, 8, 60, ROBOT]] : [])]));

test("el núcleo es la cabeza: ni la estela ni la antena lo cambian, y está donde está la cabeza", () => {
  const solo = nucleo(robotFalso(400, 200));
  const conTodo = nucleo(robotFalso(400, 200, true, true));
  assert.ok(Math.abs(solo.r - 60) <= 6, `radio ${solo.r}`);
  assert.ok(Math.abs(conTodo.r - solo.r) <= 4, "con estela y antena mide lo mismo");
  assert.ok(Math.abs(conTodo.cx - 460) <= 8 && Math.abs(conTodo.cy - 260) <= 8, `centro ${conTodo.cx}, ${conTodo.cy}`);
  assert.equal(nucleo(quitarFondo(fake(50, 50))), null, "vacío");
});

test("el núcleo no toma el torso cuando es más gordo que la cabeza: la cabeza es lo gordo que no tiene nada encima", () => {
  // Cabeza de 100 arriba, torso de 160 abajo
  const im = quitarFondo(fake(600, 600, [[250, 100, 100, 100, ROBOT], [220, 200, 160, 160, ROBOT]]));
  const n = nucleo(im);
  assert.ok(n.cy < 200, `el centro quedó en la cabeza (${n.cy})`);
  assert.ok(Math.abs(n.r - 50) <= 6, `radio ${n.r}`);
});

test("armar una fila por el núcleo: volando con estela, el robot queda del mismo tamaño y en el mismo lugar que quieto", () => {
  const recorte = (im) => {
    const b = caja(im);
    const out = { w: b.w, h: b.h, data: Buffer.alloc(b.w * b.h * 4) };
    for (let y = 0; y < b.h; y++) im.data.copy(out.data, y * b.w * 4, ((b.y + y) * im.w + b.x) * 4, ((b.y + y) * im.w + b.x + b.w) * 4);
    return out;
  };
  const frames = [robotFalso(400, 200), robotFalso(400, 200, true), robotFalso(420, 180, true, true), robotFalso(400, 200)].map(recorte);
  const ns = nucleosDe(frames);
  const s = 20 / ns[0].r;
  const fila = armarFila(frames, s, CELDA_ROBOT, ns.map((n) => ({ x: n.cx, y: n.cy, destY: 60 })));
  const cab = [0, 1, 2, 3].map((c) => {
    const cell = { w: CELDA_ROBOT[0], h: CELDA_ROBOT[1], data: Buffer.alloc(CELDA_ROBOT[0] * CELDA_ROBOT[1] * 4) };
    for (let y = 0; y < cell.h; y++) fila.data.copy(cell.data, y * cell.w * 4, (y * fila.w + c * cell.w) * 4, (y * fila.w + (c + 1) * cell.w) * 4);
    return nucleo(cell);
  });
  for (const n of cab) {
    assert.ok(Math.abs(n.r - cab[0].r) <= 2, `mismo tamaño (${n.r} y ${cab[0].r})`);
    assert.ok(Math.abs(n.cx - CELDA_ROBOT[0] / 2) <= 3, `centrado (${n.cx})`);
    assert.ok(Math.abs(n.cy - 60) <= 3, `a la misma altura (${n.cy})`);
  }
});

test("proporcionar: achica el cuerpo de Vos hacia el cuello y deja la cabeza como estaba", () => {
  // Cabeza de 120 (pelo 50 + cara 70) y un cuerpo de 300
  const alto = quitarFondo(fake(300, 500, [[100, 20, 100, 50, PELO], [110, 70, 80, 70, PIEL], [90, 140, 120, 300, SACO]]));
  const b = caja(alto);
  const f = { w: b.w, h: b.h, data: Buffer.alloc(b.w * b.h * 4) };
  for (let y = 0; y < b.h; y++) alto.data.copy(f.data, y * b.w * 4, ((b.y + y) * alto.w + b.x) * 4, ((b.y + y) * alto.w + b.x + b.w) * 4);
  const cab = medirCabeza(f);
  const out = proporcionar(f, cab.chin + 1, 0.5);
  assert.equal(medirCabeza(out).h, cab.h, "la cabeza no cambia");
  assert.ok(Math.abs(out.h - (120 + 150)) <= 3, `el cuerpo queda a la mitad (${out.h})`);
  assert.equal(proporcionar(f, cab.chin + 1, 1), f, "con las mismas proporciones, no toca nada");
});

test("arte ya alineado (Blender): cada cuadro conserva su lugar en la celda, y con una sola escala nada se mueve", () => {
  // Una tira transparente de 4 cuadros de 200: el mismo robot en el mismo lugar, y en el cuadro 3 con la mano arriba
  const im = { w: 800, h: 200, data: Buffer.alloc(800 * 200 * 4) };
  const pinta = (x0, y0, w, h) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) im.data.set([90, 220, 180, 255], (y * im.w + x) * 4);
  };
  for (let c = 0; c < 4; c++) pinta(c * 200 + 80, 60, 40, 80);
  pinta(2 * 200 + 130, 30, 10, 10);
  const cs = cuadrosAlineados(im);
  assert.deepEqual(cs.map((c) => [c.x, c.y, c.cw]), [[80, 60, 200], [80, 60, 200], [80, 30, 200], [80, 60, 200]]);
  const fila = armarFila(cs.map((c) => c.im), 0.5, CELDA_ROBOT, cs.map((c) => ({ x: c.cw / 2 - c.x, y: 140 - c.y, destY: 100 })));
  // El cuerpo cae en el mismo lugar de las 4 celdas (la mano del cuadro 3 no lo corre)
  const cuerpo = [0, 1, 2, 3].map((c) => caja(fila, c * CELDA_ROBOT[0], 62, CELDA_ROBOT[0], 40));
  for (const [c, b] of cuerpo.entries()) assert.deepEqual([b.x - c * CELDA_ROBOT[0], b.y, b.h], [cuerpo[0].x, cuerpo[0].y, cuerpo[0].h]);
});
