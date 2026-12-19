import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * Consultas de la pantalla de inicio que lanzan programas (el estado de cada herramienta, sus modelos). Corren en
 * un proceso aparte —no en el de opensoma— para que la ventana no se congele mientras las herramientas responden.
 * Uso: agents.mjs estado [fresco] | planes | modelos <herramienta> | proyectos '<["ruta", …]>' | repositorios '<{accion, datos}>'  → JSON por la salida.
 */
const root = process.env.OPENSOMA_ROOT;
const engine = (rel) => import(pathToFileURL(join(root, "src", ...rel.split("/"))).href);
const [cmd, given] = process.argv.slice(2);
// «-»: lo que se pide llega por la entrada y no por la línea de comandos (trae una clave)
const arg = given === "-" ? await new Promise((done) => {
  let all = "";
  process.stdin.setEncoding("utf8").on("data", (d) => (all += d)).on("end", () => done(all));
}) : given;

let out;
if (cmd === "estado") {
  const [{ toolsOverview }, { readPreferences }] = await Promise.all([engine("run/doctor.mjs"), engine("lib/preferences.mjs")]);
  // «fresco»: la persona acaba de iniciar sesión o de cambiar de cuenta: sin la cuenta recordada de las que tardan
  const tools = toolsOverview({ fresh: arg === "fresco" });
  out = {
    estado: Object.fromEntries(tools.map((t) => [t.id, t.status])),
    detalle: Object.fromEntries(tools.map((t) => [t.id, t.detail])),
    // Con qué cuenta está cada una (correo o usuario), para ver de dónde salen los créditos
    cuenta: Object.fromEntries(tools.filter((t) => t.account).map((t) => [t.id, t.account])),
    ...readPreferences(),
  };
} else if (cmd === "proyectos") {
  // Resumen de cada proyecto reciente (consumo de IA, sesiones, tareas) para comparar en la pantalla de inicio
  const { projectOverview } = await engine("run/projects-overview.mjs");
  const paths = JSON.parse(String(arg || "[]"));
  out = paths.map((p) => {
    try {
      return projectOverview(p);
    } catch (err) {
      return { path: p, error: String(err?.message ?? err) };
    }
  });
} else if (cmd === "planes") {
  // Uso de cada plan (con a qué hora se termina al ritmo actual) y las herramientas sin uso ahora: el cupo es de la
  // persona, no de un proyecto, por eso va en el inicio
  const [{ planUsage }, { exhaustedTools }] = await Promise.all([engine("run/usage.mjs"), engine("run/limits.mjs")]);
  out = { usage: planUsage(), exhausted: exhaustedTools() };
} else if (cmd === "modelos") {
  const { listModels } = await engine("lib/tool-models.mjs");
  out = await listModels(String(arg));
} else if (cmd === "repositorios") {
  // Los repositorios de opensoma de esta PC (donde va el backlog y lo demás que opensoma comparte): la lista, probar
  // y conectar uno, quitarlo, y los proyectos anotados en uno. Corren `git` contra la red: por eso van acá
  const repos = await engine("repos/opensoma-repos.mjs");
  const { accion, datos = {} } = JSON.parse(String(arg || "{}"));
  if (accion === "lista") out = { repos: repos.listRepos() };
  else if (accion === "conectar") out = { ...repos.addRepo({ url: datos.url, name: datos.nombre ?? null, user: datos.usuario ?? null, secret: datos.clave ?? null }), repos: repos.listRepos() };
  else if (accion === "quitar") out = { repos: repos.removeRepo(String(datos.id)) };
  else if (accion === "proyectos") out = { proyectos: repos.repoProjects(String(datos.id)) };
  else if (accion === "invitacion") out = { codigo: (await engine("repos/invite.mjs")).makeInvite(String(datos.id)) };
  else if (accion === "invitacion-abrir") {
    // La invitación que mandó otra PC: deja cargado el registro del servidor y devuelve lo que va en el formulario
    const opened = (await engine("repos/invite.mjs")).openInvite(datos.codigo);
    out = { url: opened.url, nombre: opened.name };
  }
  else if (accion.startsWith("sesion-") || accion === "app") {
    // Iniciar sesión con el navegador (GitHub o GitLab) para entrar a un repositorio
    const signIn = await engine("repos/sign-in.mjs");
    // El registro propio de un servidor: qué tipo de servidor es lo averigua el motor (le pregunta al servidor)
    if (accion === "app") await signIn.registerApp(datos.url, datos.cliente);
    if (accion === "sesion-estado" || accion === "app") out = signIn.signInStatus(datos.url);
    else if (accion === "sesion-iniciar") {
      try {
        out = await signIn.startSignIn(datos.url);
      } catch (err) {
        // Falta registrar opensoma en ese servidor: no es una falla, la pantalla pide el identificador
        if (!(err instanceof signIn.NeedsAppError)) throw err;
        out = { needsApp: true, ...signIn.signInStatus(datos.url) };
      }
    } else if (accion === "sesion-esperar") out = { ...(await signIn.waitSignIn(datos.url)), estado: signIn.signInStatus(datos.url), repos: repos.listRepos() };
    else if (accion === "sesion-cancelar") out = { ok: signIn.cancelSignIn() };
    else if (accion === "sesion-cerrar") out = { ok: signIn.signOut(datos.url), estado: signIn.signInStatus(datos.url), repos: repos.listRepos() };
    else throw new Error(`Consulta desconocida: repositorios ${accion}`);
  }
  else throw new Error(`Consulta desconocida: repositorios ${accion}`);
} else {
  throw new Error(`Consulta desconocida: ${cmd}`);
}
process.stdout.write(JSON.stringify(out));
