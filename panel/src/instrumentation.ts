/**
 * Al arrancar el servidor del panel: se precalienta lo que más tarda (revisar las herramientas, el consumo) y se
 * arranca el vigía de cambios del proyecto (`lib/live/`), así la primera pantalla no espera. Corre por detrás: el
 * servidor no espera a que termine (Next sí espera a `register`).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // El idioma de los textos con tr() antes de cargar cualquier pantalla: las constantes de los módulos se arman una vez,
  // al cargarlos, y tienen que salir en el mismo idioma que en el navegador (opensoma vuelve a levantar el panel si cambia)
  const [{ setTextLocale }, { serverLocale }] = await Promise.all([import("./i18n/text"), import("./i18n/server-locale")]);
  setTextLocale(serverLocale());
  setTimeout(() => {
    import("./lib/live/prewarm").then((m) => m.precalentar()).catch(() => {});
  }, 0);
}
