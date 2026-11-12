// Para las pruebas con node --test: los archivos de la Oficina se importan entre sí sin extensión (como en el resto del
// panel, que lo resuelve Next); acá se prueba con `.ts` si no se encuentra. Lo registra la prueba que lo necesita.
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (err) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) return next(`${specifier}.ts`, context);
    throw err;
  }
}
