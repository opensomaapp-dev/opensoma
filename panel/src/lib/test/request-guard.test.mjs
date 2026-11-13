// Quién puede llamar a la API del panel (`lib/request-guard.ts`): solo su propia interfaz.
import { test } from "node:test";
import assert from "node:assert/strict";
import { guardApiRequest } from "../request-guard.ts";

const HOST = "127.0.0.1:52110";
const req = (over = {}) => guardApiRequest({ method: "POST", pathname: "/api/runs", host: HOST, origin: `http://${HOST}`, fetchSite: "same-origin", ...over });

test("la interfaz del panel pasa, y también lo que no viene de un navegador (opensoma reenviando lo del celular)", () => {
  assert.equal(req(), null);
  assert.equal(req({ method: "GET", origin: null }), null, "un GET del propio panel no trae Origin");
  assert.equal(req({ origin: null, fetchSite: null }), null, "opensoma (sin encabezados de navegador)");
  assert.equal(req({ host: "localhost:3000", origin: "http://localhost:3000" }), null, "el panel en desarrollo");
  assert.equal(req({ host: "[::1]:52110", origin: "http://[::1]:52110" }), null);
  assert.equal(req({ method: "GET", origin: null, fetchSite: "none" }), null, "escribir la dirección a mano");
});

test("otra página de la misma máquina, en otro puerto, no puede manejar el panel", () => {
  // El servidor de desarrollo del proyecto que arman los agentes, con dependencias de terceros
  assert.match(req({ origin: "http://localhost:3000", fetchSite: "same-site" }) ?? "", /bloqueado/);
  assert.match(req({ origin: "http://127.0.0.1:3000", fetchSite: null }) ?? "", /Origen no permitido/, "aunque el navegador no mande Sec-Fetch-Site");
  assert.match(req({ origin: "http://localhost:52110", fetchSite: null }) ?? "", /Origen no permitido/, "mismo puerto, otro nombre de máquina");
  assert.match(req({ method: "GET", origin: null, fetchSite: "same-site" }) ?? "", /bloqueado/, "ni siquiera leer");
});

test("otro sitio web no pasa (CSRF) ni un dominio apuntando a la máquina (DNS rebinding)", () => {
  assert.match(req({ origin: "https://sitio-malo.com", fetchSite: "cross-site" }) ?? "", /bloqueado/);
  assert.match(req({ origin: "https://sitio-malo.com", fetchSite: null }) ?? "", /Origen no permitido/);
  assert.match(req({ origin: "http://127.0.0.1:52110.sitio-malo.com", fetchSite: null }) ?? "", /Origen no permitido/);
  assert.match(req({ host: "sitio-malo.com", origin: "http://sitio-malo.com" }) ?? "", /localhost/);
  assert.match(req({ host: null }) ?? "", /localhost/);
  assert.match(req({ origin: "null" }) ?? "", /Origen no permitido/, "un iframe aislado o un archivo local");
  assert.match(req({ origin: "no es una dirección", fetchSite: null }) ?? "", /Origen no permitido/);
  assert.match(req({ origin: "file://", fetchSite: null }) ?? "", /Origen no permitido/);
});

test("la vuelta del login OAuth es la única que entra desde otro sitio, y solo por GET a su ruta", () => {
  const back = { method: "GET", pathname: "/api/tools/oauth/callback", origin: null, fetchSite: "cross-site" };
  assert.equal(req(back), null);
  assert.match(req({ ...back, method: "POST" }) ?? "", /bloqueado/);
  assert.match(req({ ...back, pathname: "/api/tools/oauth/callback/otra" }) ?? "", /bloqueado/);
  assert.match(req({ ...back, host: "sitio-malo.com" }) ?? "", /localhost/, "igual tiene que llegar a la máquina local");
});

test("con opensoma, la API exige la credencial de ese arranque: otro programa de la PC no pasa", () => {
  const T = "a".repeat(64);
  const local = { origin: null, fetchSite: null, expected: T };
  assert.equal(req({ ...local, given: T }), null, "opensoma (la ventana o lo que reenvía del celular)");
  assert.match(req({ ...local, given: null }) ?? "", /no viene de opensoma/, "un programa cualquiera: sin credencial");
  assert.match(req({ ...local, given: "b".repeat(64) }) ?? "", /no viene de opensoma/, "una credencial inventada");
  assert.match(req({ ...local, given: T.slice(0, 63) }) ?? "", /no viene de opensoma/, "casi igual");
  assert.match(req({ ...local, given: `${T}a` }) ?? "", /no viene de opensoma/, "más larga");
  assert.match(req({ ...local, given: "" }) ?? "", /no viene de opensoma/);
  assert.match(req({ ...local, method: "GET", given: null }) ?? "", /no viene de opensoma/, "tampoco leer");
  // Con la credencial siguen valiendo las otras reglas (otra página no pasa aunque la tuviera)
  assert.match(req({ expected: T, given: T, origin: "http://localhost:3000", fetchSite: "same-site" }) ?? "", /bloqueado/);
  // La vuelta del login OAuth viene del navegador del sistema, sin credencial: la cubre su `state`
  assert.equal(req({ expected: T, given: null, method: "GET", pathname: "/api/tools/oauth/callback", origin: null, fetchSite: "cross-site" }), null);
  // Sin opensoma (el panel abierto para desarrollar) no se exige
  assert.equal(req({ origin: null, fetchSite: null, expected: null, given: null }), null);
});
