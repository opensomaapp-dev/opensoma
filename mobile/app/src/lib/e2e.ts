import nacl from 'tweetnacl';

/**
 * **Cifrado de punta a punta** entre el celular y la PC. El puente transporta los pedidos pero no los lee: lo que se
 * pide y lo que se contesta va cifrado con las claves de las dos puntas.
 *
 * - Cada punta tiene un par de claves (X25519). La pública se reparte por el puente; la privada queda en el celular
 *   (en el almacenamiento cifrado, con el vínculo).
 * - Un mensaje va en una «caja» (`nacl.box`) que solo abre la otra punta y que prueba quién la cerró. Lo que se cifra
 *   es JSON; viaja como `{ n, c }` en base64.
 * - El código QR trae la clave pública de la PC y un secreto que no pasa por el puente: con él el celular «firma» su
 *   clave (`sign`) y la PC comprueba que nadie la cambió. Sin QR (vínculo por la cuenta), las dos puntas muestran un
 *   código de seguridad (`safetyCode`) para comparar.
 *
 * Es el mismo formato que `desktop/lib/e2e.cjs` (una prueba de la app de escritorio cruza los dos). Sin nada de React
 * Native: los números al azar los pone quien lo usa (`setRandomSource`), con `expo-crypto` en el celular.
 */
export type Keys = { pub: string; sec: string };
export type Sealed = { n: string; c: string };

/** De dónde salen los bytes al azar (tweetnacl no los tiene en React Native: se los da `expo-crypto`). */
export function setRandomSource(fill: (bytes: Uint8Array) => void) {
  nacl.setPRNG((x, n) => {
    const v = new Uint8Array(n);
    fill(v);
    for (let i = 0; i < n; i++) x[i] = v[i];
    v.fill(0);
  });
}

// Base64 a mano: `atob`/`btoa` no están en todos los motores, y esto corre igual en el celular, la web y las pruebas
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += ALPHABET[a >> 2] + ALPHABET[((a & 3) << 4) | (b >> 4)];
    out += i + 1 < bytes.length ? ALPHABET[((b & 15) << 2) | (c >> 6)] : '=';
    out += i + 2 < bytes.length ? ALPHABET[c & 63] : '=';
  }
  return out;
}
export function fromBase64(text: string): Uint8Array {
  const clean = String(text ?? '').replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => (i + k < clean.length ? ALPHABET.indexOf(clean[i + k]) : -1));
    out[o++] = (a << 2) | (b >> 4);
    if (c >= 0) out[o++] = ((b & 15) << 4) | (c >> 2);
    if (d >= 0) out[o++] = ((c & 3) << 6) | d;
  }
  return out.subarray(0, o);
}

// UTF-8 a mano, por lo mismo (TextEncoder no está garantizado)
function utf8(text: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let c = text.charCodeAt(i);
    // Un par sustituto (un emoji) es un solo carácter de cuatro bytes
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
      const low = text.charCodeAt(i + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        c = 0x10000 + ((c - 0xd800) << 10) + (low - 0xdc00);
        i++;
      }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return new Uint8Array(out);
}
function fromUtf8(bytes: Uint8Array): string {
  // De a tramos: con un archivo adjunto el texto es largo y sumar de a un carácter es lento
  const parts: string[] = [];
  let chunk: number[] = [];
  const flush = () => {
    if (chunk.length) parts.push(String.fromCharCode.apply(null, chunk));
    chunk = [];
  };
  for (let i = 0; i < bytes.length; ) {
    const a = bytes[i++];
    let c: number;
    if (a < 0x80) c = a;
    else if (a < 0xe0) c = ((a & 31) << 6) | (bytes[i++] & 63);
    else if (a < 0xf0) c = ((a & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    else c = ((a & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    if (c >= 0x10000) {
      c -= 0x10000;
      chunk.push(0xd800 + (c >> 10), 0xdc00 + (c & 1023));
    } else chunk.push(c);
    if (chunk.length >= 4096) flush();
  }
  flush();
  return parts.join('');
}

/** ¿Es una clave pública (32 bytes en base64)? */
export const isKey = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(v);

/** Un par de claves nuevo, en base64. */
export function newKeys(): Keys {
  const k = nacl.box.keyPair();
  return { pub: toBase64(k.publicKey), sec: toBase64(k.secretKey) };
}

/** Cifra `value` (lo que entre en JSON) para la otra punta. */
export function seal(value: unknown, theirPub: string, mySec: string): Sealed {
  const n = nacl.randomBytes(nacl.box.nonceLength);
  const c = nacl.box(utf8(JSON.stringify(value)), n, fromBase64(theirPub), fromBase64(mySec));
  return { n: toBase64(n), c: toBase64(c) };
}

/** Abre lo que cifró la otra punta. `undefined` si no se puede (otra clave, alterado, con otra forma). */
export function open<T = unknown>(sealed: unknown, theirPub: string, mySec: string): T | undefined {
  try {
    const s = sealed as Partial<Sealed> | null;
    if (!s || typeof s.n !== 'string' || typeof s.c !== 'string' || !isKey(theirPub)) return undefined;
    const n = fromBase64(s.n);
    if (n.length !== nacl.box.nonceLength) return undefined;
    const plain = nacl.box.open(fromBase64(s.c), n, fromBase64(theirPub), fromBase64(mySec));
    return plain ? (JSON.parse(fromUtf8(plain)) as T) : undefined;
  } catch {
    return undefined;
  }
}

/** Prueba que una clave pública es de este celular, con el secreto que trajo el código QR. */
export function sign(secret: string, pub: string): Sealed {
  const n = nacl.randomBytes(nacl.secretbox.nonceLength);
  return { n: toBase64(n), c: toBase64(nacl.secretbox(fromBase64(pub), n, fromBase64(secret))) };
}

/**
 * El código de seguridad del vínculo: seis dígitos que salen de las dos claves públicas. Si el que muestra opensoma
 * y el que muestra el celular son el mismo, nadie cambió las claves en el medio.
 */
export function safetyCode(pubA: string | null | undefined, pubB: string | null | undefined): string | null {
  if (!isKey(pubA) || !isKey(pubB)) return null;
  const [x, y] = [pubA, pubB].sort();
  const h = nacl.hash(utf8(`opensoma:${x}:${y}`));
  const n = ((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0;
  const s = String(n % 1_000_000).padStart(6, '0');
  return `${s.slice(0, 3)} ${s.slice(3)}`;
}
