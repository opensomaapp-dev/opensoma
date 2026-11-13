/**
 * La credencial de la API del panel. opensoma genera una al azar cada vez que levanta el panel y se la pasa en
 * `OPENSOMA_PANEL_TOKEN`; la ventana de opensoma la manda sola en cada pedido (encabezado `x-opensoma-token`, lo agrega
 * el proceso principal: las pantallas nunca la ven) y `proxy.ts` rechaza lo que no la traiga. Así un programa
 * cualquiera de la PC que encuentre el puerto no puede lanzar sesiones ni pisar claves.
 *
 * Se lee una sola vez y **se saca del entorno**: el panel lanza las sesiones, y lo que queda en su entorno lo heredan
 * los agentes (que corren sin pedir permisos). Va en `globalThis` porque Next carga este módulo en más de una copia.
 *
 * Sin la variable (el panel abierto con `next dev` para desarrollar, sin opensoma) no se exige nada.
 */
const KEY = "__opensomaPanelToken";
const ENV = "OPENSOMA_PANEL_TOKEN";

export function panelToken(): string | null {
  const shared = globalThis as unknown as Record<string, string | null | undefined>;
  if (shared[KEY] === undefined) {
    shared[KEY] = process.env[ENV] || null;
    delete process.env[ENV];
  }
  return shared[KEY] ?? null;
}
