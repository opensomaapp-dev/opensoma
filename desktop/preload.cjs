const { contextBridge, ipcRenderer } = require("electron");

// Lo único que la pantalla de inicio puede pedirle a la app.
// El idioma de opensoma y su diccionario (ui/i18n.js): se piden al cargar para dibujar la pantalla ya traducida
let i18n = { locale: "es", messages: {} };
try {
  i18n = ipcRenderer.sendSync("studio:i18n") ?? i18n;
} catch {
  /* sin respuesta: queda en castellano */
}

contextBridge.exposeInMainWorld("studio", {
  i18n,
  // El panel cambió el idioma (Configuración): opensoma rearma su menú
  idiomaCambiado: () => ipcRenderer.invoke("studio:idioma-cambiado"),
  // Elegir el idioma desde el inicio ("es" | "en" | "sistema"): opensoma lo guarda y vuelve a cargar el inicio
  idioma: (idioma) => ipcRenderer.invoke("studio:idioma", idioma),
  // El tema del inicio ("claro" | "oscuro" | "sistema"): sin argumento devuelve el elegido
  tema: (tema) => ipcRenderer.invoke("studio:tema", tema),
  recent: () => ipcRenderer.invoke("studio:recent"),
  pick: (title) => ipcRenderer.invoke("studio:pick", title),
  info: (dir) => ipcRenderer.invoke("studio:info", dir),
  init: (dir) => ipcRenderer.invoke("studio:init", dir),
  // route: pantalla del panel a la que ir (ej. "/sessions/<sesión>"); sin ella, la de siempre
  open: (dir, route) => ipcRenderer.invoke("studio:open", dir, route),
  forget: (dir) => ipcRenderer.invoke("studio:forget", dir),
  version: () => ipcRenderer.invoke("studio:version"),
  // La dirección de la Oficina mínima de una sesión que trabaja en un proyecto reciente (la ventanita del inicio)
  oficinaMini: (dir, runId) => ipcRenderer.invoke("studio:oficina-mini", { dir, runId }),
  herramientas: () => ipcRenderer.invoke("studio:herramientas"),
  // Agente por defecto: estado de cada herramienta, la elegida y sus modelos
  agentesEstado: (fresh) => ipcRenderer.invoke("studio:agentes-estado", { fresh: fresh === true }),
  agenteDefecto: (tool, model) => ipcRenderer.invoke("studio:agente-defecto", { tool, model }),
  modelos: (tool) => ipcRenderer.invoke("studio:modelos", tool),
  // Consumo de IA, sesiones y tareas de cada proyecto reciente (pantalla de inicio)
  proyectosResumen: () => ipcRenderer.invoke("studio:proyectos-resumen"),
  // Uso de cada plan y a qué hora se termina al ritmo actual (pantalla de inicio)
  planes: () => ipcRenderer.invoke("studio:planes"),
  // Los repositorios de opensoma de esta PC (donde va el backlog y lo demás que opensoma comparte entre las PCs)
  repositorios: {
    lista: () => ipcRenderer.invoke("studio:repositorios", { accion: "lista" }),
    conectar: (url, nombre, cuenta) => ipcRenderer.invoke("studio:repositorios", { accion: "conectar", datos: { url, nombre, usuario: cuenta?.usuario, clave: cuenta?.clave } }),
    quitar: (id) => ipcRenderer.invoke("studio:repositorios", { accion: "quitar", datos: { id } }),
    proyectos: (id) => ipcRenderer.invoke("studio:repositorios", { accion: "proyectos", datos: { id } }),
    // Iniciar sesión con el navegador (GitHub o GitLab) para entrar a un repositorio: cómo se puede entrar, empezar
    // (abre el navegador y devuelve el código a escribir), esperar a que se confirme, cancelar, cerrar la sesión, y
    // cargar el registro propio de un servidor (el identificador público de la aplicación; el tipo de servidor lo averigua el motor)
    // La invitación: el código que esta PC le pasa a otra para que conecte el mismo repositorio sin cargar nada a
    // mano (no lleva claves), y abrir el que mandó otra
    invitacion: (id) => ipcRenderer.invoke("studio:repositorios", { accion: "invitacion", datos: { id } }),
    abrirInvitacion: (codigo) => ipcRenderer.invoke("studio:repositorios", { accion: "invitacion-abrir", datos: { codigo } }),
    sesion: {
      estado: (url) => ipcRenderer.invoke("studio:repositorios", { accion: "sesion-estado", datos: { url } }),
      iniciar: (url) => ipcRenderer.invoke("studio:repositorios", { accion: "sesion-iniciar", datos: { url } }),
      esperar: (url) => ipcRenderer.invoke("studio:repositorios", { accion: "sesion-esperar", datos: { url } }),
      cancelar: (url) => ipcRenderer.invoke("studio:repositorios", { accion: "sesion-cancelar", datos: { url } }),
      cerrar: (url) => ipcRenderer.invoke("studio:repositorios", { accion: "sesion-cerrar", datos: { url } }),
      app: (url, cliente) => ipcRenderer.invoke("studio:repositorios", { accion: "app", datos: { url, cliente } }),
    },
  },
  // Abre el dictado del sistema (Windows: Win+H; macOS: Iniciar dictado): escribe lo que decís en la caja con el foco
  dictado: () => ipcRenderer.invoke("studio:dictado"),
  // Mobile: conexión con el puente y vinculación (la usa la pantalla Mobile del panel)
  movil: {
    estado: () => ipcRenderer.invoke("studio:movil-estado"),
    configurar: (url) => ipcRenderer.invoke("studio:movil-configurar", { url }),
    codigo: () => ipcRenderer.invoke("studio:movil-codigo"),
    // Código con el QR ya dibujado (lo usa el inicio de opensoma, que no tiene librerías)
    qr: () => ipcRenderer.invoke("studio:movil-qr"),
    desvincular: (id) => ipcRenderer.invoke("studio:movil-desvincular", { id }),
    pedirCodigo: (email) => ipcRenderer.invoke("studio:movil-cuenta-codigo", { email }),
    entrar: (email, codigo) => ipcRenderer.invoke("studio:movil-cuenta-entrar", { email, codigo }),
    salir: () => ipcRenderer.invoke("studio:movil-cuenta-salir"),
    carpeta: () => ipcRenderer.invoke("studio:movil-carpeta"),
    elegirCarpeta: () => ipcRenderer.invoke("studio:movil-carpeta-elegir"),
    onCambio: (cb) => {
      const h = (_e, s) => cb(s);
      ipcRenderer.on("studio:movil-cambio", h);
      return () => ipcRenderer.removeListener("studio:movil-cambio", h);
    },
  },
  // Las otras PCs (los «pisos»): la lista, leer algo de una, pedirle que haga algo sobre una de sus sesiones (según
  // el permiso de quien pide) y los avisos de que algo cambió
  pisos: {
    lista: () => ipcRenderer.invoke("studio:pisos"),
    pedir: (pc, ruta) => ipcRenderer.invoke("studio:piso-pedido", { pc, ruta }),
    operar: (pc, ruta, cuerpo) => ipcRenderer.invoke("studio:piso-operar", { pc, ruta, cuerpo }),
    avisar: (tema) => ipcRenderer.send("studio:piso-avisar", { tema }),
    alCambiar: (cb) => {
      const h = (_e, n) => cb(n);
      ipcRenderer.on("studio:piso-novedad", h);
      return () => ipcRenderer.removeListener("studio:piso-novedad", h);
    },
  },
  // Meet: la línea directa con otra PC (llamar, atender, mensajes de texto y de voz, cortar)
  meet: {
    enviar: (pc, mensaje) => ipcRenderer.invoke("studio:meet-enviar", { pc, mensaje }),
    alRecibir: (cb) => {
      const h = (_e, m) => cb(m);
      ipcRenderer.on("studio:meet", h);
      return () => ipcRenderer.removeListener("studio:meet", h);
    },
  },
  // La organización de la cuenta: varias personas, cada una con su cuenta y su permiso
  organizacion: {
    ver: () => ipcRenderer.invoke("studio:organizacion"),
    cambiar: (accion, datos) => ipcRenderer.invoke("studio:organizacion-cambiar", { accion, datos }),
  },
  // Terminal de un paso tomado por una persona (la usa el panel)
  // Versión nueva del panel armada en segundo plano: avisar y usarla sin cerrar opensoma
  panelNuevo: {
    hay: () => ipcRenderer.invoke("studio:panel-hay-nuevo"),
    usar: () => ipcRenderer.invoke("studio:panel-usar-nuevo"),
    onListo: (cb) => {
      const h = () => cb();
      ipcRenderer.on("studio:panel-nuevo", h);
      return () => ipcRenderer.removeListener("studio:panel-nuevo", h);
    },
  },
  terminal: {
    open: (runId, step, cols, rows) => ipcRenderer.invoke("studio:term-open", { runId, step, cols, rows }),
    // Consola nativa de una herramienta, opcionalmente como el agente de un rol
    // login: en vez de la consola, el login de esa herramienta en una integración (ej. Figma)
    openConsole: (tool, role, session, cols, rows, login) => ipcRenderer.invoke("studio:console-open", { tool, role, session, cols, rows, login }),
    // Terminal del sistema (PowerShell en Windows) en la carpeta del proyecto, como la de un editor
    openShell: (session, cols, rows) => ipcRenderer.invoke("studio:shell-open", { session, cols, rows }),
    input: (id, data) => ipcRenderer.send("studio:term-input", { id, data }),
    resize: (id, cols, rows) => ipcRenderer.send("studio:term-resize", { id, cols, rows }),
    close: (id) => ipcRenderer.send("studio:term-close", { id }),
    onData: (cb) => {
      const h = (_e, p) => cb(p);
      ipcRenderer.on("studio:term-data", h);
      return () => ipcRenderer.removeListener("studio:term-data", h);
    },
    onExit: (cb) => {
      const h = (_e, p) => cb(p);
      ipcRenderer.on("studio:term-exit", h);
      return () => ipcRenderer.removeListener("studio:term-exit", h);
    },
  },
});
