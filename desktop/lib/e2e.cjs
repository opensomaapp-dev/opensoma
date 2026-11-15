const nacl = require("tweetnacl");

/**
 * **Cifrado de punta a punta** entre esta PC y cada celular (u otra PC) que le habla por el puente. El puente
 * transporta, pero no lee: lo que se pide y lo que se contesta va cifrado con las claves de las dos puntas.
 *
 * - Cada punta tiene un **par de claves** (X25519). La pública se reparte por el puente; la privada no sale del
 *   dispositivo (acá queda cifrada con la protección del sistema, como las demás claves de opensoma).
 * - Un mensaje va en una «caja» (`nacl.box`: X25519 + XSalsa20-Poly1305) que solo abre la otra punta y que prueba
 *   quién la cerró. Lo que se cifra es JSON; viaja como `{ n, c }` en base64.
 * - **Que el puente no pueda cambiar las claves**: el código QR lleva la clave pública de la PC y un secreto que no
 *   pasa por el puente; el celular «firma» su clave con ese secreto (`sign`) y la PC lo comprueba (`verify`). Sin QR
 *   (vínculo por la cuenta), la clave se acepta la primera vez y queda fija; las dos puntas muestran un **código de
 *   seguridad** (`safetyCode`) para compararlo a ojo.
 *
 * El mismo formato está en la app del celular (`mobile/app/src/lib/e2e.ts`); una prueba cruza los dos.
 */

const b64 = (bytes) => Buffer.from(bytes).toString("base64");
const raw = (text) => new Uint8Array(Buffer.from(String(text ?? ""), "base64"));
/** ¿Es una clave pública (32 bytes en base64)? */
const isKey = (v) => typeof v === "string" && /^[A-Za-z0-9+/]{43}=$/.test(v);

/** Un par de claves nuevo: `{ pub, sec }` en base64. */
function newKeys() {
  const k = nacl.box.keyPair();
  return { pub: b64(k.publicKey), sec: b64(k.secretKey) };
}

/** Cifra `value` (lo que entre en JSON) para la otra punta. */
function seal(value, theirPub, mySec) {
  const n = nacl.randomBytes(nacl.box.nonceLength);
  const c = nacl.box(new TextEncoder().encode(JSON.stringify(value)), n, raw(theirPub), raw(mySec));
  return { n: b64(n), c: b64(c) };
}

/** Abre lo que cifró la otra punta. `undefined` si no se puede (otra clave, alterado, con otra forma). */
function open(sealed, theirPub, mySec) {
  try {
    if (!sealed || typeof sealed.n !== "string" || typeof sealed.c !== "string" || !isKey(theirPub)) return undefined;
    const n = raw(sealed.n);
    if (n.length !== nacl.box.nonceLength) return undefined;
    const plain = nacl.box.open(raw(sealed.c), n, raw(theirPub), raw(mySec));
    return plain ? JSON.parse(new TextDecoder().decode(plain)) : undefined;
  } catch {
    return undefined;
  }
}

/** Un secreto de un solo uso para el código QR (no pasa por el puente). */
const newSecret = () => b64(nacl.randomBytes(nacl.secretbox.keyLength));

/** El celular prueba que una clave pública es suya, con el secreto del QR. */
function sign(secret, pub) {
  const n = nacl.randomBytes(nacl.secretbox.nonceLength);
  return { n: b64(n), c: b64(nacl.secretbox(raw(pub), n, raw(secret))) };
}

/** ¿Esa firma prueba que `pub` es de quien tenía el secreto del QR? */
function verify(secret, signature, pub) {
  try {
    if (!signature || !isKey(pub) || raw(secret).length !== nacl.secretbox.keyLength) return false;
    const n = raw(signature.n);
    if (n.length !== nacl.secretbox.nonceLength) return false;
    const plain = nacl.secretbox.open(raw(signature.c), n, raw(secret));
    return Boolean(plain) && b64(plain) === pub;
  } catch {
    return false;
  }
}

/**
 * El código de seguridad de un vínculo: seis dígitos que salen de las dos claves públicas. Si el que muestra la PC y
 * el que muestra el celular son el mismo, nadie cambió las claves en el medio.
 */
function safetyCode(pubA, pubB) {
  if (!isKey(pubA) || !isKey(pubB)) return null;
  const [x, y] = [pubA, pubB].sort();
  const h = nacl.hash(new TextEncoder().encode(`opensoma:${x}:${y}`));
  const n = ((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0;
  const s = String(n % 1_000_000).padStart(6, "0");
  return `${s.slice(0, 3)} ${s.slice(3)}`;
}

module.exports = { newKeys, seal, open, newSecret, sign, verify, safetyCode, isKey };
