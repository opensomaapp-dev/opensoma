/**
 * Motor de la Oficina: convierte lo que pasa en una sesión (los eventos de `events.jsonl` y su `state.json`) en una
 * oficina con personajes que trabajan, se pasan carpetas, levantan la mano y festejan.
 *
 * Es independiente a propósito: no importa nada del motor de opensoma ni del panel (ni siquiera sus tipos). Lee los
 * eventos de forma defensiva (cualquier campo puede faltar) y nunca escribe nada: si el formato de un evento cambia,
 * a lo sumo el personaje no se anima, pero la sesión sigue igual. Todo es TypeScript sin dependencias, así se prueba
 * con `node --test` (ver `test/engine.test.mjs`).
 */

// ── Tipos ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Un evento de la sesión, tal como llega de `/api/runs/<id>` (solo se usan algunos campos, todos opcionales). */
export type OfficeEvent = { type: string; at?: string; [k: string]: unknown };

/** Lo que el motor necesita del `state.json` de la sesión. */
export type OfficeRunInput = {
  id: string;
  order?: string;
  status?: string;
  roles?: { id: string; tool?: string | null; model?: string | null }[];
  tasks?: Record<string, { status?: string; title?: string; role?: string; verified?: boolean | null; skipped?: boolean }>;
  gate?: { key?: string; message?: string } | null;
  pendingQuestions?: number;
  /**
   * Qué roles planifican (trabajan una vez, antes de las tareas), cuáles cierran y cuáles entregan: del
   * `teamSnapshot` de la sesión. Con eso la planificación va a la mesa (F2), el cierre junta los cubos (F15) y la
   * entrega sale por la ventana (F17). Sin datos, se deduce de lo que pasa.
   */
  stages?: { plan?: string[]; close?: string[]; publish?: string[] };
};

export type Pt = { x: number; y: number };

export type ActorState = "idle" | "work" | "blocked" | "sleep" | "door" | "party";

/**
 * Un paso de lo que un robot va a hacer (los ejecuta `tick`, de a uno): caminar, esperar, dar el cubo a otro, volver a
 * su lugar, mover una tarjeta del pizarrón (cuando la toca), tomar o dejar el cubo, decir algo, o desvanecerse (las
 * copias en paralelo, al terminar).
 */
type PlanStep =
  | { kind: "go"; to: Pt }
  | { kind: "wait"; ms: number }
  | { kind: "give"; to: string; task: string | null }
  | { kind: "home" }
  | { kind: "card"; task: string }
  | { kind: "pick"; task: string; carry: CarryKind }
  | { kind: "drop" }
  | { kind: "say"; text: string; tone: Tone }
  | { kind: "vanish" }
  /** Le hace decir algo a otro robot (lo usa Vos: «¡Gracias!» cuando le lleva la respuesta). */
  | { kind: "sayTo"; key: string; text: string; tone: Tone }
  /** Vos lee una tarjeta del pizarrón un rato (globito con el texto «cargando»). */
  | { kind: "read"; task: string; status: string; ms: number }
  /** Vos hace una animación de su hoja (fila 1 a 9) durante un rato. */
  | { kind: "anim"; row: number; ms: number }
  /** Vos terminó lo que vino a hacer (después sale por su puerta, si nadie lo necesita). */
  | { kind: "hide" }
  /** Vos abre o cierra su puerta. */
  | { kind: "door"; open: boolean }
  /** Vos aparece en el marco de su puerta (ya abierta) y pasa a estar en la oficina. */
  | { kind: "enter" }
  /** Vos cruza su puerta hacia afuera (deja de verse). */
  | { kind: "leave" }
  /** Deja un cubo en la mesa holográfica (la orden y lo que la acompaña). */
  | { kind: "table"; cube: CarryKind }
  /** Un robot se corre a un costado de su puesto (cuando tomás el control) o vuelve. */
  | { kind: "aside"; key: string; on: boolean }
  /** Pega en el pizarrón la próxima tarjeta que espera (F3); si quedan, sigue. */
  /** Junta el cubo del puesto de otro (el cierre, F15). */
  | { kind: "collect"; key: string }
  /** La entrega sale por la ventana (F17). */
  | { kind: "ship" }
  /** Se teletransporta en el teletransportador: se desvanece y vuelve a aparecer (con la herramienta nueva). */
  | { kind: "beam"; ms: number }
  /** Agarra su café en la máquina (lo lleva un rato). */
  | { kind: "cup" }
  /** Vos se sienta en el sillón (su rato de café). */
  | { kind: "sit" }
  /** Vos agarra su taza en la máquina de café. */
  | { kind: "bossCup" }
  /** Terminó la reunión con ese agente en la sala: se levanta y vuelve a lo suyo. */
  | { kind: "release"; key: string }
  /** Abre un cajón del archivador (saca o guarda una carpeta) y espera a que se cierre. */
  | { kind: "file"; ms: number }
  /** Vos ya le dio la respuesta a la visita de otra oficina: se va. */
  | { kind: "visitOut" }
  /** Vos dice algo (su globo). */
  | { kind: "bossSay"; text: string; tone: Tone };

/**
 * Qué cubo lleva un robot: el de una tarea que toma o pasa (`task`, cian), una devolución (`back`, naranja), una
 * tarea terminada que lleva al pizarrón (`done`, verde) o una rama que trae el dron (`branch`, violeta).
 */
export type CarryKind = "task" | "back" | "done" | "branch" | "order" | "spec" | "prev" | "prs" | "answer" | "note" | "package" | "chip" | "plan";

/**
 * El color de cada cubo (lo usan el dibujo y el dron): la tarea (cian), una devolución (naranja), hecha (verde), una
 * rama (violeta), la orden (dorado), su especificación (celeste), lo de la sesión anterior (gris), revisiones de PRs
 * (naranja claro), tu respuesta (blanco), tu nota (dorado), el paquete de la entrega (violeta), una herramienta que
 * trae el dron (cian) y el plan (celeste).
 */
export const CARRY_COLOR: Record<CarryKind, string> = {
  task: "#3ee6f0",
  back: "#ff9f43",
  done: "#4ade80",
  branch: "#c38cff",
  order: "#f6c945",
  spec: "#7cc4ff",
  prev: "#9aa4b8",
  prs: "#ffb36b",
  answer: "#ffffff",
  note: "#f6c945",
  package: "#b48cff",
  chip: "#7cf3ff",
  plan: "#7cc4ff",
};

/** Qué le pasó a la herramienta de un robot (F11): cada motivo tiene su animación en el puesto. */
export type ToolFx = "limite" | "falla" | "sesion" | "colgada" | "consolas" | "rescate" | "escalar" | "vos" | "local";

/** Vos (la persona): entra por su puerta cuando hace algo (dar la orden, responder, aprobar…) y se va. */
export type Boss = {
  x: number;
  y: number;
  path: Pt[];
  plan: PlanStep[];
  wait: number;
  /** Está en la oficina haciendo algo (camina, deja la orden, festeja). */
  busy: boolean;
  /** Animación forzada (fila de su hoja) y hasta cuándo. */
  anim: number | null;
  animUntil: number;
  carrying: CarryKind | null;
  walkPhase: number;
  /** Para dónde camina (para elegir la animación y espejarla). */
  dir: { x: number; y: number };
  /** Está en un puesto con el control de un paso (F21): la clave del robot. */
  at: string | null;
  /** Está leyendo una tarjeta del pizarrón (la que pasó a Hechas o Trabadas) y hasta cuándo. */
  reading?: { task: string; status: string; until: number } | null;
  /** Está dentro de la oficina (se ve): entra y sale por su puerta, nunca aparece ni desaparece en el medio. */
  inside?: boolean;
  /** Su puerta está abierta: la abre al entrar, la deja abierta mientras está y la cierra al salir. */
  doorOpen?: boolean;
  /**
   * Su rato de café en el sillón: hasta cuándo, y si está sentado ahora (se levanta para ir al pizarrón o a lo que
   * haga falta, y si le queda tiempo, vuelve a sentarse).
   */
  lounge?: { until: number; seated: boolean; /** En qué lugar de la cocina está (o va), desde cuándo, y si ya pasó del café a otra cosa. */ spot?: number; since?: number; moved?: boolean } | null;
  /** Lo que dice (en la reunión con la visita de otra oficina) y hasta cuándo se ve. */
  say?: { text: string; until: number; tone: Tone } | null;
  /** Tiene su taza de café en la mano. */
  cup?: boolean;
  /** Desde cuándo puede volver a entrar a tomarse un café (así no entra a cada rato). */
  loungeNext?: number;
  /** Lo que Vos tenía que hacer mientras estaba en una llamada entre personas: lo hace cuando cortan. */
  later?: { steps: PlanStep[]; stay: boolean }[];
};

/**
 * Una línea de la terminal de un robot: una acción de su herramienta (`tool`: leer, editar, correr), lo que escribe
 * (`text`), o el arranque y el final de cada paso.
 */
export type TermLine = { at: string | null; kind: "tool" | "text" | "start" | "ok" | "fail"; text: string };

/** Cuántas líneas recuerda cada terminal (las más viejas se van). */
export const TERM_MAX = 60;

/**
 * Una cápsula por los tubos de luz del techo: sube del puesto de quien la manda, cruza por arriba y baja en el puesto
 * de quien la recibe. Lleva una tarea, una devolución o una consulta (`question`).
 */
export type Capsule = { from: number; to: number; key: string; start: number; ms: number; carry: CarryKind | "question"; text: string; arrived: boolean };
/** Cuánto sigue encendido el tubo después de que llegó la cápsula (se apaga de a poco). */
export const TUBE_FADE_MS = 500;

/** Un archivo del mapa del código: la última vez que lo tocó cada robot (`t` en el reloj de la oficina) y si lo cambió. */
export type FileTouch = { by: Record<string, { t: number; write: boolean }> };
/** Cuántos archivos guarda el mapa (se olvidan los que hace más que nadie toca). */
export const FILES_MAX = 240;
/** Cuánto se ve iluminado un archivo después de tocarlo. */
export const FILE_LIT_MS = 6000;
/** Dos robots que cambian el mismo archivo con menos de esto entre uno y otro: conflicto a la vista. */
export const FILE_CLASH_MS = 90_000;
/** Lo que pasó antes de abrir la oficina: está en el mapa, pero no iluminado. */
const LONG_AGO = -1e9;
const CODE_EXT = new Set("ts tsx js jsx mjs cjs json md mdx py go rs java kt kts cs rb php css scss sass less html htm vue svelte yml yaml toml ini sql sh ps1 bat txt xml swift c h cc cpp hpp m dart lua r scala ex exs erl hs ml clj gradle csv tf proto graphql prisma env lock".split(" "));
const WRITE_TOOL = /^(edit|multiedit|write|notebookedit|str_replace\w*|apply_?patch|patch|create|crea|edita|borra|escribe|modifica|delete|replace|insert)\b/i;

/**
 * El archivo que nombra una acción de la herramienta («Edit C:\\proy\\src\\a.ts», «edita src/a.ts», «Lee specs/x.md»), con
 * barras normales; `null` si no nombra ninguno (un comando, una búsqueda). Sin barra, solo con una extensión conocida
 * (así «mcp.board_list» o «v1.2» no son archivos).
 */
export function fileOfActivity(text: string): { path: string; write: boolean } | null {
  const t = text.trim();
  if (!t || t.startsWith("$")) return null;
  for (const m of t.matchAll(/(?:[A-Za-z]:)?[\\/]?(?:[\w.@-]+[\\/])*[\w@-][\w.@-]*\.([A-Za-z][A-Za-z0-9]{0,7})(?![\w.])/g)) {
    const raw = m[0];
    const slash = /[\\/]/.test(raw);
    // Una dirección web no es un archivo del proyecto
    if (/https?:\/*\S*$/i.test(t.slice(0, m.index))) continue;
    if (!slash && !CODE_EXT.has(m[1].toLowerCase())) continue;
    return { path: raw.replace(/\\/g, "/"), write: WRITE_TOOL.test(t) };
  }
  return null;
}

function touchFile(world: OfficeWorld, a: Actor, text: string, instant: boolean) {
  const f = fileOfActivity(text);
  if (!f) return;
  const files = (world.files ??= {});
  const entry = (files[f.path] ??= { by: {} });
  const was = entry.by[a.key];
  entry.by[a.key] = { t: instant ? LONG_AGO : world.t, write: f.write || (was?.write ?? false) };
  const keys = Object.keys(files);
  if (keys.length > FILES_MAX) {
    const last = (k: string) => Math.max(...Object.values(files[k].by).map((b) => b.t));
    keys.sort((x, y) => last(x) - last(y));
    for (const k of keys.slice(0, keys.length - FILES_MAX)) delete files[k];
  }
}

/** Un archivo del mapa, listo para dibujar: su ruta corta, si está iluminado, quién lo toca y si hay conflicto. */
export type CodeBlock = { path: string; lit: boolean; write: boolean; who: string | null; clash: boolean };

/**
 * El mapa del código para la mesa, ordenado por ruta (así los de una misma carpeta quedan juntos). Las rutas absolutas
 * se acortan quitando la carpeta que comparten (la del proyecto), para que coincidan con las relativas.
 */
export function codeMap(world: OfficeWorld): CodeBlock[] {
  const files = world.files ?? {};
  const paths = Object.keys(files);
  const isAbs = (p: string) => /^([A-Za-z]:)?\//.test(p);
  const abs = paths.filter(isAbs);
  // La carpeta del proyecto: si una herramienta dio la ruta completa y otra la relativa del mismo archivo, sale de ahí;
  // si no, la carpeta que comparten todas las completas
  let prefix = "";
  for (const r of paths.filter((p) => !isAbs(p))) {
    const a = abs.find((x) => x.endsWith(`/${r}`));
    if (a) {
      prefix = a.slice(0, a.length - r.length);
      break;
    }
  }
  if (!prefix && abs.length > 1) {
    const parts = abs.map((p) => p.split("/").slice(0, -1));
    const common: string[] = [];
    for (let i = 0; parts.every((p) => i < p.length && p[i] === parts[0][i]); i++) common.push(parts[0][i]);
    prefix = common.length ? `${common.join("/")}/` : "";
  } else if (!prefix && abs.length === 1) prefix = abs[0].slice(0, abs[0].lastIndexOf("/") + 1);
  // El mismo archivo con ruta completa y relativa es uno solo: se juntan quiénes lo tocaron
  const merged = new Map<string, Record<string, { t: number; write: boolean }>>();
  for (const [p, f] of Object.entries(files)) {
    const short = prefix && p.startsWith(prefix) ? p.slice(prefix.length) : p;
    const by = merged.get(short) ?? {};
    for (const [k, b] of Object.entries(f.by)) {
      const was = by[k];
      by[k] = was && was.t > b.t ? { t: was.t, write: was.write || b.write } : { t: b.t, write: b.write || (was?.write ?? false) };
    }
    merged.set(short, by);
  }
  return [...merged.entries()]
    .map(([path, byMap]) => {
      const by = Object.entries(byMap);
      const recent = by.filter(([, b]) => world.t - b.t < FILE_LIT_MS).sort((x, y) => y[1].t - x[1].t);
      const writers = by.filter(([, b]) => b.write && world.t - b.t < FILE_CLASH_MS);
      return { path, lit: recent.length > 0, write: recent.some(([, b]) => b.write), who: recent[0]?.[0] ?? null, clash: writers.length > 1 && world.status !== "done" };
    })
    .sort((x, y) => x.path.localeCompare(y.path));
}

/** ¿La herramienta se quedó sin cupo? (hasta que vuelve a trabajar en un paso) */
export function toolOut(world: OfficeWorld, tool: string): { until: string | null; t: number } | null {
  return world.limits?.[tool] ?? null;
}

function termLine(a: Actor, kind: TermLine["kind"], text: string, at: string | null) {
  const term = (a.term ??= []);
  term.push({ at, kind, text: short(text, 400) });
  if (term.length > TERM_MAX) term.splice(0, term.length - TERM_MAX);
}

export type Actor = {
  /** Clave del personaje: el rol, o `rol·2` si el rol trabaja en paralelo en otra tarea. */
  key: string;
  role: string;
  /** Escritorio que ocupa (índice en `world.desks`). */
  desk: number;
  x: number;
  y: number;
  state: ActorState;
  tool: string | null;
  model: string | null;
  /**
   * Con qué herramienta **se ve** el robot: cambia cuando la persona le cambia la herramienta (sale del ascensor con
   * otro modelo y otro color: `lookShift`). `lookBase`: la que tenía al principio (volver a ella lo deja como era);
   * `lookNext`: la que va a mostrar cuando el ascensor lo traiga de vuelta. Opcionales: lo guardado antes no los tiene.
   */
  lookTool?: string | null;
  lookBase?: string | null;
  lookNext?: string | null;
  task: string | null;
  step: number | null;
  /** Lo último que hizo (para el panel de al lado). */
  last: string | null;
  /** Su terminal: lo último que hizo, línea por línea (la terminal holográfica que se abre al tocarlo). */
  term?: TermLine[];
  /** Consultas a la persona sin responder. */
  asking: number;
  /** Lo que dice (`from`: cuándo empezó a decirlo, para escribirlo letra por letra). */
  bubble: { text: string; until: number; tone: Tone; from?: number } | null;
  /** La tarea del cubo que lleva (o `null`) y qué cubo es. */
  carrying: string | null;
  carryKind: CarryKind;
  /** Lo que opensoma hace antes de que trabaje: prepara su copia, o le trajo una rama con conflictos. */
  phase: "preparando" | "conflicto" | null;
  /** Copia en paralelo que terminó y se desvaneció (no se dibuja; se reusa si el rol vuelve a necesitar otra). */
  away: boolean;
  /** Cuándo empezó a desvanecerse, y cuándo apareció (para el destello). */
  fade: number | null;
  spawn: number | null;
  /** Dónde trabaja ahora si no es su puesto: la mesa (planificación, reuniones) o el rack (verificación, integración). */
  meeting: Pt | null;
  /**
   * Su asiento en la sala de reuniones, mientras está ahí por algo que necesita a la persona (te hizo una consulta, o
   * vino otra oficina): es su lugar hasta que eso se resuelve, pase lo que pase con su trabajo mientras tanto.
   */
  room?: Pt | null;
  /** Lo último que le pasó a su herramienta (F11) y cuándo, para animarlo en el puesto. */
  toolFx: { kind: ToolFx; t: number } | null;
  /** La carta que acaba de usar (un poder o un objeto) y cuándo, para mostrarla un momento sobre su robot. */
  cardFx?: CardFx | null;
  /** Hasta cuándo espera que se renueve el plan (hora ISO), para el reloj sobre su base. */
  sleepUntil: string | null;
  /** Hasta cuándo suena la alarma de consumo sobre su puesto (F19). */
  alarm: number;
  /** El último globito de actividad (para no llenar la pantalla: uno cada tanto y si dice algo nuevo). */
  lastTalk: { t: number; text: string };
  /** Se corrió a un costado porque tomaste el control de su paso (F21). */
  aside: boolean;
  path: Pt[];
  plan: PlanStep[];
  wait: number;
  idleSince: number;
  /** Mira hacia abajo (de frente) o hacia arriba (de espaldas, sentado frente a su monitor). */
  facing: "front" | "back";
  walkPhase: number;
  /** Está respondiendo un chat con la persona (va a su puesto a trabajar mientras tanto). */
  chatting: boolean;
  /** El chat lo puso a trabajar (al terminar el chat, vuelve a quedar libre). */
  chatWork: boolean;
  /** Llegó por el teletransportador y todavía tiene que ir a su lugar. */
  arrive?: boolean;
  /** Cuándo se teletransportó (para el destello: se desvanece y vuelve a aparecer). */
  beam?: number | null;
  /** Desde cuándo espera (sin cupo o tu respuesta), cuándo fue por el último café y hasta cuándo lo lleva. */
  waitSince?: number | null;
  coffeeAt?: number;
  cup?: number;
  /** Lleva un libro de la biblioteca de la cocina (lo sacó y va a leerlo a un sillón, o lo está leyendo). */
  book?: boolean;
  /** De qué biblioteca lo sacó (su índice entre los muebles de la cocina): a esa le falta el libro. */
  bookFrom?: number;
};

export type Tone = "info" | "ok" | "warn" | "bad";

export type Desk = { x: number; y: number; seat: Pt; owner: string };

export type FeedItem = { at: string | null; text: string; tone: Tone; role: string | null };

/**
 * Una consulta o una devolución pendiente. `from` es quien pregunta o quien devuelve (null: la verificación o la
 * integración, que salen del rack); `to`, quien tiene que responder o corregir. `round`: la vuelta de la devolución.
 * `done`: cuándo se resolvió (el hilo se pone verde un momento y se va).
 */
export type PendingLink = {
  kind: "question" | "return";
  from: string | null;
  to: string;
  task: string | null;
  round: number;
  start: number;
  done: number | null;
  /** De qué robot es cada punta (un rol puede tener copias en paralelo, cada una en su puesto). Lo guardado antes no lo tiene. */
  fromKey?: string | null;
  toKey?: string | null;
};

/** Cuánto dura el hilo verde de algo que se resolvió, y la onda del puesto que recibe. */
export const LINK_DONE_MS = 1600;
export const RIPPLE_MS = 1400;

/** Lo que se sabe de una tarea (para el pizarrón de tareas y su detalle en la demo): título, responsable, verificación y su historial. */
/** Una verificación (`verify_started` → `verify`). `ok` es null mientras corre. */
export type Verif = { task: string | null; command: string | null; by: string | null; at: string | null; ok: boolean | null; ms: number | null; output: string | null };

/** Cuántas verificaciones se recuerdan y cuánto del final de su salida (el mundo se guarda en el navegador). */
const VERIFS_MAX = 20;
const VERIF_OUTPUT_MAX = 2000;

export type TaskInfo = {
  title: string | null;
  role: string | null;
  verified: boolean | null;
  log: FeedItem[];
  /** Los roles que trabajaron en ella, en el orden en que empezaron (para mostrar sus robots). */
  workers: string[];
  /** Cuántas veces se la devolvieron a alguien para corregir (la marca ↺ del pizarrón). */
  returns: number;
  /** Se salteó desde «Cómo seguir»: cuenta como hecha, pero no se hizo. */
  skipped: boolean;
  /** Quién tiene ahora el cubo de la tarea (la clave del robot): a quién se lo pasan cuando sigue otro rol. */
  holder: string | null;
};

/** Las cuatro columnas del pizarrón, en orden. */
export const COLUMNS = ["pending", "running", "done", "blocked"] as const;

/** En qué columna del pizarrón va una tarea según su estado (lo que no se conoce, a «Por hacer»). */
export function columnOf(status: string): (typeof COLUMNS)[number] {
  if (status === "done" || status === "running" || status === "blocked") return status;
  return "pending";
}

/** Un papelito del festejo: en baldosas, con su altura `z`. */
export type Particle = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; color: string };

/** Un papelito en el piso: lo que quedó de una tarea cerrada, al lado del puesto donde se hizo (en baldosas). */
export type Scrap = {
  x: number;
  y: number;
  rot: number;
  color: string;
  task: string;
  /** Cuándo cayó (para verlo caer girando); sin dato, ya estaba en el piso. */
  born?: number;
};
/**
 * Una chispa que vuela del piso a la columna «Hechas» del pizarrón (un papelito barrido), desde cuándo. Sale de la
 * aspiradora (`x`, `y`): antes de `start`, el papelito va en espiral hacia ella desde donde estaba (`from`).
 */
export type Spark = { x: number; y: number; start: number; color: string; from?: Pt; rot?: number };
/**
 * El robot de limpieza: duerme en su base del rincón; cuando hay papelitos sale, los barre (cada uno se va como una
 * chispa al pizarrón), salta contento y vuelve a dormir.
 */
export type Cleaner = {
  x: number;
  y: number;
  path: Pt[];
  mode: "dock" | "go" | "sweep" | "happy" | "home";
  /** Hasta cuándo barre o festeja; `next`: cuándo levanta el próximo papelito. */
  until: number;
  next: number;
  walkPhase: number;
  /** Hacia dónde fue lo último que se movió (para elegir el cuadro y si va espejado). */
  dir: Pt;
};

export type OfficeWorld = {
  runId: string;
  title: string;
  status: string;
  actors: Actor[];
  desks: Desk[];
  /** La sala: crece cuando se suma un puesto. */
  room: Room;
  /** La cocina de la oficina clara (`setKitchen`): donde descansa el equipo. Sin ella, cada uno en su base de carga. */
  kitchen?: Kitchen | null;
  /**
   * La disposición con la que arrancó (`layoutRoom`): no cambia aunque después se sumen puestos. `null` mientras se
   * arma el equipo al crear el mundo; lo guardado antes no la tiene y se fija con la sala que tenga al sumar un puesto.
   */
  layout?: RoomLayout | null;
  /** Estado de cada tarea, para el pizarrón. */
  tasks: Record<string, string>;
  gate: { message: string; role: string | null } | null;
  questions: number;
  /** Detalle de cada tarea (el estado va en `tasks`). */
  taskInfo: Record<string, TaskInfo>;
  rack: { state: "quiet" | "busy" | "ok" | "fail"; until: number };
  /** Verificaciones de la sesión que pasaron y que fallaron (para su pantalla). */
  checks: { ok: number; fail: number };
  /**
   * Las verificaciones de la sesión, la más nueva primero (para la ventana del rack): de qué tarea, con qué comando,
   * quién la llevó, cuánto tardó y el final de lo que devolvió. Opcional, como `files`: lo guardado antes no lo tiene.
   */
  verifs?: Verif[];
  gauge: { level: number; alert: string | null; until: number };
  feed: FeedItem[];
  fx: Particle[];
  /**
   * Tarjetas del pizarrón que todavía se muestran en su columna anterior: un robot va caminando a moverlas (la
   * tarjeta cambia cuando él la toca). `until` es un tope, por si el robot no llega.
   */
  held: Record<string, { status: string; until: number }>;
  /** Tarjetas que brillan un momento (al moverse), con su color. */
  glow: Record<string, { until: number; color: string }>;
  /** Carteles sobre un puesto (por índice de puesto): «Vuelta 2», «Preparando»… */
  deskNote: Record<number, { text: string; until: number; tone: Tone }>;
  /**
   * Las consultas entre roles sin responder y las devoluciones sin corregir: un hilo de luz entre los dos puestos y un
   * ícono sobre el robot mientras siguen pendientes (`pendingLinks`). Opcional: lo guardado antes no lo tiene.
   */
  links?: PendingLink[];
  /** La onda en el puesto que recibe una consulta o una devolución (por índice de puesto): el color y cuándo llegó. */
  ripples?: Record<number, { color: "question" | "return"; start: number }>;
  /** Un viaje del dron: lleva un cubo de un lugar a un robot (una devolución de la verificación, una rama). */
  drone: { from: Pt; to: Pt; start: number; ms: number; carry: CarryKind | null; give: string | null; text: string } | null;
  /** La vuelta grande del dron por la oficina (verificación final), desde cuándo. */
  lap: number | null;
  /** Qué roles planifican, cierran y entregan (ver `OfficeRunInput.stages`). */
  stages: { plan: string[]; close: string[]; publish: string[] };
  /** Vos. */
  boss: Boss;
  /** El archivador tiene un cajón abierto: quién lo usa y hasta cuándo. */
  cabinet?: { by: string; since: number; until: number } | null;
  /** La visita de otra oficina que vino a pedir algo (`setVisit`); `null` o nada si no hay. */
  visit?: Visit | null;
  /**
   * La pantalla muestra el aviso de **llamada entrante** y espera a que la persona atienda (`acceptCall`) o la deje
   * para después (`declineCall`). Sin esto (una pantalla que no tiene el aviso), la llamada se atiende sola.
   */
  callsAsk?: boolean;
  /** Los pedidos cuya visita ya se fue sin respuesta (para no volver a entrar por el mismo pedido). */
  visitsGone?: string[];
  /**
   * Las cartas de cada rol (sus skills y sus integraciones, con su nombre): las pone la pantalla cuando las lee
   * (`setCards`). Sin ellas (la demo, el celular) igual se reconoce lo que se nombra sin dudas, con su id.
   */
  cards?: Record<string, RoleDeck>;
  /** Lo que fue haciendo cada rol en la sesión, para sus cartas de logro (`achievements` en `stats.ts`). */
  deeds?: Record<string, Deeds>;
  /** La hora de afuera (0 a 24) para el cielo de la ventana. Sin dato (lo normal), la hora de la PC. Para pruebas. */
  hour?: number;
  /** Lo que hay sobre la mesa holográfica: los cubos de la orden, un cartel (la orden, una pregunta) y el informe. */
  table: { cubes: CarryKind[]; title: string | null; titleUntil: number; report: boolean };
  /**
   * El mapa del código de la mesa: los archivos que tocaron los agentes en esta sesión y quién y cuándo los tocó
   * (`touchFile`). Opcional: lo guardado antes de que existiera no lo tiene.
   */
  files?: Record<string, FileTouch>;
  /** Las cápsulas que viajan por los tubos de luz del techo, de un puesto a otro (`sendTube`). */
  tubes?: Capsule[];
  /** Cuántos pases pudieron ir caminando (se alternan con el tubo, ver `byTube`). */
  tubeTurn?: number;
  /** Las herramientas que se quedaron sin cupo (la reserva vacía en el panel de consumo), hasta que vuelven a trabajar. */
  limits?: Record<string, { until: string | null; t: number }>;
  /** Los papelitos del piso, las chispas que van al pizarrón y el robot de limpieza (opcionales, como `files`). */
  scraps?: Scrap[];
  sparks?: Spark[];
  cleaner?: Cleaner;
  /** Un cartel sobre el pizarrón: la ruta de un pedido (F4) o «Cierre» (F15). */
  boardNote: { text: string; until: number } | null;
  /** La entrega que salió por la ventana (F17): el holograma con lo entregado, hasta cuándo. */
  delivered: { text: string; until: number } | null;
  /** El paquete que vuela por la ventana (hacia afuera o de vuelta) y desde cuándo. */
  flight: { out: boolean; start: number } | null;
  /** Cuándo se encendieron las luces (al abrir o retomar: la entrada, F0). */
  entrance: number;
  /** Tarjetas que esperan que quien armó las tareas las pegue (F3). */
  /** El último rol que planificó (el que arma las tareas y las pega). */
  lastPlanner: string | null;
  /** El robot donde se frenó algo por última vez (si la sesión se frena, queda con su "!"). */
  trouble: string | null;
  /** Tiempo de la animación (ms): avanza con `tick`, no con el reloj de la PC (así se puede probar y repetir). */
  t: number;
  /** Cuántos eventos se aplicaron (para redibujar el panel de al lado). */
  version: number;
};

// ── Plano de la oficina ──────────────────────────────────────────────────────────────────────────────────────────
//
// El piso es una grilla de baldosas: `x` crece hacia abajo a la derecha y `y` hacia abajo a la izquierda (la vista
// isométrica la arma `draw.ts`). Las dos paredes del fondo son la de `y = 0` (derecha: pizarrón y tu puerta) y la de
// `x = 0` (izquierda: ventana y pantallas). La sala crece con el equipo: un puesto de 2 × 2 por personaje, en una
// grilla con pasillos, y una base de carga para cada uno adelante.

/** Un rectángulo del piso, en baldosas. */
export type Box = { x: number; y: number; w: number; h: number };

/**
 * Algo colgado de una pared: `from` y `len` en baldosas a lo largo de ella. Equipos grandes: `zoneboard` es el tablero
 * de una zona (`index` es el número de la zona y `zone` su clave), `progress` el avance por zona y `ticker` el cartel
 * de noticias (estos dos, en lo que queda libre de la pared derecha).
 */
export type WallItem = { kind: "board" | "door" | "window" | "screen" | "zoneboard" | "progress" | "ticker"; wall: "L" | "R"; from: number; len: number; index: number; zone?: string };

export type Furniture = { kind: "rack" | "sofa" | "mesa" | "planta" | "mesa-sala" | "pizarra-sala" | "borde"; box: Box };

export type Room = {
  /** Tamaño del piso en baldosas. */
  gx: number;
  gy: number;
  furniture: Furniture[];
  wall: WallItem[];
  /** Una base de carga por puesto (por su índice). */
  chargers: Pt[];
  /** Frente a tu puerta, frente al pizarrón y frente al rack. */
  door: Pt;
  board: Pt;
  rack: Pt;
  /**
   * Equipos grandes (`docs/es/arquitectura/oficina/MAPA-GRANDE.md`, paso 2): las zonas de la sala, de atrás hacia adelante; cada una es un
   * rectángulo del piso (`x0..x1`, `y0..y1`) con sus puestos y, detrás, el pasillo con sus bases de carga. Las chicas
   * comparten franja. Sin zonas (equipo chico), la sala de siempre.
   */
  zones?: Zone[];
};

/** Una zona de la sala (equipos grandes): planificación, un grupo de roles que trabajan, o cierre y entrega. */
export type Zone = {
  key: string;
  label: string;
  kind: "plan" | "trabajo" | "cierre";
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Dónde empieza su pasillo con las bases de carga (de `yc` a `y1`). Opcional: lo guardado antes no lo tiene. */
  yc?: number;
  /** La punta derecha de su pasillo, que se guarda libre (ninguna base la pisa): ahí termina la senda del pasillo. */
  sign?: Pt;
};

/**
 * Cuántas bases de carga entran por fila en el pasillo de una zona de `w` puestos de ancho: una cada 1,5 baldosas,
 * menos el último lugar de la derecha, que queda libre en la punta del pasillo (`zone.sign`), tenga la zona los agentes
 * que tenga (si no entran, las bases siguen en otra fila del pasillo).
 */
const basesPerRow = (w: number) => Math.max(1, Math.floor((w * PITCH.x) / 1.5) - 1);

/**
 * Las franjas de la sala por zonas: una zona que no entra en una fila (`cols` puestos) arranca su franja; las chicas
 * se juntan una al lado de la otra (con `ZONE_GAP` lugares libres entre ellas) mientras entren. Cada franja: sus filas de puestos y
 * el pasillo de atrás con las bases de carga (`depth`, en baldosas).
 */
/**
 * El aire entre zonas, para que la sala no quede amontonada: `ZONE_GAP` columnas de puestos libres entre dos zonas de
 * una misma franja y `BAND_GAP` baldosas de piso libre entre una franja y la siguiente (fuera de las zonas).
 */
const ZONE_GAP = 2;
const BAND_GAP = 2;

function packZones(sizes: [string, number][], cols: number) {
  const bands: { rows: number; used: number; depth: number; items: { key: string; col: number; size: number; rows: number }[] }[] = [];
  for (const [key, size] of sizes) {
    const rows = Math.ceil(size / cols);
    const w = Math.min(size, cols);
    const last = bands.at(-1);
    if (rows === 1 && last && last.rows === 1 && last.used + ZONE_GAP + w <= cols) {
      last.items.push({ key, col: last.used + ZONE_GAP, size, rows });
      last.used += ZONE_GAP + w;
    } else bands.push({ rows, used: w, depth: 0, items: [{ key, col: 0, size, rows }] });
  }
  // Fondo de cada franja: sus filas y el pasillo (tantas filas de bases como hagan falta en la zona más llena)
  for (const b of bands) {
    const chargerRows = Math.max(...b.items.map((it) => Math.ceil(it.size / basesPerRow(Math.min(it.size, cols)))));
    b.depth = b.rows * PITCH.y + chargerRows * 1.5 + 1;
  }
  return bands;
}

/** Desde cuántos puestos la sala se arma por zonas (con menos, entra entera en la pantalla y queda como siempre). */
export const ZONED_FROM = 13;
/** La disposición de la sala con la que arrancó la sesión: por zonas o no, cuántas columnas de puestos y su ancho. */
export type RoomLayout = { zoned: boolean; cols?: number; gx: number };

/**
 * La zona de un rol: planifica, cierra o entrega (las etapas del equipo, `world.stages`), o trabaja en las tareas; los
 * que trabajan se agrupan por rol sin el número del final (dev-backend-1 y dev-backend-2 van juntos). Agnóstico: sale
 * del equipo, no de que sea software.
 */
export function zoneKeyOf(stages: OfficeWorld["stages"], role: string): string {
  if (stages.plan.includes(role)) return "plan";
  if (stages.close.includes(role) || stages.publish.includes(role)) return "cierre";
  return `t:${role.replace(/[-_ ]?\d+$/, "") || role}`;
}

/** El nombre de una zona para su cartel: «Planificación», «Cierre y entrega» o el del grupo («Dev backend»). */
function zoneLabel(key: string): string {
  if (key === "plan") return L`Planificación`;
  if (key === "cierre") return L`Cierre y entrega`;
  const name = key.slice(2).replace(/[-_]+/g, " ").trim();
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Paso entre puestos (el puesto ocupa 2 × 2; el resto es pasillo y el lugar del robot). */
const PITCH = { x: 3, y: 4 };
/** Desde dónde se puede colgar algo de la pared de atrás: antes están los racks y el ascensor, que la tapan. */
const LIFT_WALL = 4.6;
// (a la izquierda de los puestos queda un pasillo, con la biblioteca contra la pared)
const X0 = 4;
/** Lo que mide, a lo ancho, la franja de la derecha de los puestos: ahí va la sala de reuniones. */
const MEETING_STRIP = 8;
const Y0 = 5;
const SPEED = 0.003; // baldosas por ms
/** Cuánto tarda en desvanecerse una copia en paralelo que terminó (y en aparecer, con su destello). */
export const FADE_MS = 800;
const BUBBLE_MS = 4500;
/** Cada cuánto, como mucho, un robot dice en un globito lo que está haciendo (F6: el resto, en sus pantallas). */
const TALK_MS = 8000;

/**
 * Arma la sala para `n` puestos: tamaño, puestos, muebles, cosas de las paredes y bases de carga. Con `zoneKeys` (la
 * zona de cada puesto, `zoneKeyOf`) y un equipo grande (`ZONED_FROM`), la sala se arma por **zonas**: de atrás (el
 * pizarrón y tu puerta) hacia adelante, planificación, cada grupo de roles que trabaja en el orden del equipo, y cierre
 * y entrega; cada zona con sus puestos y, detrás, un pasillo con las bases de carga de los suyos. Las zonas chicas van
 * una al lado de la otra y el ancho se elige para que la sala quede lo más cuadrada posible.
 *
 * `fixed`: la disposición con la que arrancó la sesión (`OfficeWorld.layout`). Con ella la sala **no cambia de forma**
 * cuando se suma un puesto en medio de la sesión (una copia en paralelo): sigue siendo por zonas o no, con las mismas
 * columnas y el mismo ancho; el puesto nuevo va en el lugar que sigue y, si hace falta, la sala crece hacia adelante.
 * Sin esto, al pasar de `ZONED_FROM` puestos la oficina entera se rearmaba por zonas delante de quien la miraba.
 */
export function layoutRoom(n: number, zoneKeys?: string[], fixed?: RoomLayout): { room: Room; desks: { x: number; y: number; seat: Pt }[]; cols: number } {
  const count = Math.max(1, n);
  const zoned = fixed ? fixed.zoned && Boolean(zoneKeys) : Boolean(zoneKeys && n >= ZONED_FROM);
  // Por zonas: el orden es planificación, los grupos que trabajan (como aparecen en el equipo) y el cierre
  const order = zoned ? [...new Set(zoneKeys)].sort((a, b) => (a === "plan" ? -1 : b === "plan" ? 1 : a === "cierre" ? 1 : b === "cierre" ? -1 : 0)) : [];
  const sizes = order.map((key) => [key, zoneKeys!.filter((k) => k === key).length] as [string, number]);
  // Más ancha que profunda (así entra mejor en la pantalla) y con filas parejas; por zonas, el ancho que deja la sala
  // más cuadrada (las zonas chicas comparten franja: ver `packZones`)
  let cols = count <= 3 ? count : Math.ceil(Math.sqrt(count * 1.5));
  let rows = Math.ceil(count / cols);
  cols = Math.ceil(count / rows);
  if (fixed?.cols) {
    cols = fixed.cols;
    rows = Math.ceil(count / cols);
  } else if (zoned) {
    let best = Number.POSITIVE_INFINITY;
    for (let c = 4; c <= 16; c++) {
      const w = X0 + c * PITCH.x + MEETING_STRIP;
      const d = Y0 + packZones(sizes, c).reduce((sum, b) => sum + b.depth + BAND_GAP, 0) + 1;
      if (Math.abs(w - d) < best) {
        best = Math.abs(w - d);
        cols = c;
      }
    }
  }
  // Mínimo 18 × 17: entran el pizarrón, tu puerta, la ventana y las tres pantallas. Sin zonas, además, todas las bases
  // de carga en una sola fila contra la pared de adelante: en una segunda fila los robots de adelante tapan a los de
  // atrás y parecen fuera de su base
  // Por zonas, al menos 29: las tres pantallas pasan a la pared derecha, antes del pizarrón (ver más abajo)
  // (20 y no 18, y 31 por zonas: el ascensor va en la pared de atrás, entre los racks y lo que cuelga de ella)
  // (con la disposición fija, el ancho de cuando arrancó: las bases de carga que no entren van en otra fila)
  const gx = fixed?.gx ?? Math.max(24, X0 + cols * PITCH.x + MEETING_STRIP, zoned ? 35 : Math.ceil(3 + Math.min(count, ZONED_FROM - 1) * 1.5));
  const perRow = Math.floor((gx - 3) / 1.5);
  /** Una fila de puestos en `y`, centrada si no está llena. */
  const row = (y: number, inRow: number, c: number) => {
    const x = X0 + ((cols - inRow) * PITCH.x) / 2 + c * PITCH.x;
    // El robot trabaja del lado de abajo a la izquierda del puesto, mirando sus pantallas
    return { x, y, seat: { x: x + 1, y: y + 2.6 } };
  };

  const desks: { x: number; y: number; seat: Pt }[] = [];
  const chargers: Pt[] = [];
  let gy: number;
  let zones: Zone[] | undefined;
  if (zoned) {
    zones = [];
    let y = Y0;
    for (const band of packZones(sizes, cols)) {
      // La franja, centrada
      const off = (cols - band.used) / 2;
      for (const it of band.items) {
        const mine = zoneKeys!.map((k, i) => (k === it.key ? i : -1)).filter((i) => i >= 0);
        const w = Math.min(it.size, cols);
        const x0 = X0 + (off + it.col) * PITCH.x;
        mine.forEach((desk, j) => {
          const r = Math.floor(j / cols);
          const inRow = Math.min(cols, mine.length - r * cols);
          const x = x0 + ((w - inRow) * PITCH.x) / 2 + (j % cols) * PITCH.x;
          desks[desk] = { x, y: y + r * PITCH.y, seat: { x: x + 1, y: y + r * PITCH.y + 2.6 } };
        });
        // El pasillo de atrás de la zona, con las bases de carga de los suyos (debajo de sus puestos)
        const per = basesPerRow(w);
        const y1 = y + it.rows * PITCH.y;
        // Las filas de bases, en tresbolillo: el robot de atrás se ve entre dos de adelante y no queda tapado
        mine.forEach((desk, j) => {
          const r = Math.floor(j / per);
          chargers[desk] = { x: x0 + 0.6 + (j % per) * 1.5 + (r % 2) * 0.75, y: y1 + 0.2 + r * 1.5 };
        });
        zones.push({ key: it.key, label: zoneLabel(it.key), kind: it.key === "plan" ? "plan" : it.key === "cierre" ? "cierre" : "trabajo", x0: x0 - 0.5, x1: x0 + w * PITCH.x - 0.5, y0: y - 0.6, y1: y + band.depth - 0.6, yc: y1 - 0.4, sign: { x: x0 + w * PITCH.x - 1.3, y: y1 + 0.2 } });
      }
      y += band.depth + BAND_GAP;
    }
    gy = Math.max(17, Math.ceil(y + 1));
  } else {
    const chargerRows = Math.ceil(count / perRow);
    gy = Math.max(17, Math.ceil(Y0 + rows * PITCH.y + 1 + chargerRows * 1.5));
    for (let i = 0; i < n; i++) desks.push(row(Y0 + Math.floor(i / cols) * PITCH.y, Math.min(cols, n - Math.floor(i / cols) * cols), i % cols));
    // Si igual hacen falta más filas (un equipo grande sin zonas), en tresbolillo
    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / perRow);
      chargers.push({ x: 2 + (i % perRow) * 1.5 + (r % 2) * 0.75, y: gy - 1.2 - r * 1.5 });
    }
  }

  // El pizarrón, centrado sobre los puestos (sin pisar tu puerta; por zonas, después de las tres pantallas)
  // Nada cuelga de la pared de atrás antes de `LIFT_WALL`: ahí están los racks y, al lado, el ascensor (que es alto)
  const boardFrom = Math.min(Math.max(zoned ? LIFT_WALL + 10.5 : LIFT_WALL + 0.4, X0 + (cols * PITCH.x - 1 - 10) / 2), gx - 15);
  const doorFrom = gx - 4;
  const wall: WallItem[] = [
    { kind: "board", wall: "R", from: boardFrom, len: 10, index: 0 },
    { kind: "door", wall: "R", from: doorFrom, len: 3, index: 0 },
    { kind: "window", wall: "L", from: 1, len: 4.5, index: 0 },
  ];
  if (zones) {
    // Por zonas, la pared izquierda es de los tableros de cada zona, cada uno a la altura de la suya (las paredes
    // quedan al fondo: así no tapan ni puestos ni robots). Las zonas que comparten franja los ponen uno al lado del
    // otro. Las tres pantallas pasan a la pared derecha, entre el rack y el pizarrón.
    [0, 3.5, 7].forEach((d, index) => wall.push({ kind: "screen", wall: "R", from: LIFT_WALL + d, len: 3, index }));
    let free = 6;
    zones.forEach((z, index) => {
      const from = Math.max(free, (z.y0 + z.y1) / 2 - 1.5);
      wall.push({ kind: "zoneboard", wall: "L", from, len: 3, index, zone: z.key });
      free = from + 3.4;
    });
    gy = Math.max(gy, Math.ceil(free + 0.6));
    // Lo que queda libre de la pared derecha (entre las pantallas y el pizarrón, y entre el pizarrón y tu puerta): en el
    // tramo más largo, el avance por zona; el cartel de noticias, en el otro tramo si alcanza o, si no, arriba del
    // avance (va más alto en la pared: no se pisan). Si no queda un tramo de 4, no van.
    const gaps = [
      [LIFT_WALL + 10.4, boardFrom - 0.3],
      [boardFrom + 10.3, doorFrom - 0.3],
    ]
      .map(([a, b]) => ({ a, len: b - a }))
      .filter((g) => g.len >= 4)
      .sort((p, q) => q.len - p.len);
    if (gaps[0]) {
      const g = gaps[0];
      const len = Math.min(g.len, 9);
      wall.push({ kind: "progress", wall: "R", from: g.a + (g.len - len) / 2, len, index: 0 });
      const tg = gaps[1] ?? g;
      const tl = Math.min(tg.len, 14);
      wall.push({ kind: "ticker", wall: "R", from: tg.a + (tg.len - tl) / 2, len: tl, index: 0 });
    }
  } else {
    [6.5, 10, 13.5].forEach((from, index) => wall.push({ kind: "screen", wall: "L", from, len: 3, index }));
    // Otra ventana al exterior, en el tramo de pared que queda libre entre el pizarrón y tu puerta (si entra)
    const free = doorFrom - 0.5 - (boardFrom + 10.5);
    if (free >= 3) {
      const len = Math.min(4.5, free);
      wall.push({ kind: "window", wall: "R", from: boardFrom + 10.5 + (free - len) / 2, len, index: 1 });
    }
  }
  const room: Room = {
    gx,
    gy,
    furniture: [
      // Dos gabinetes de servidores, uno al lado del otro contra la pared derecha
      { kind: "rack", box: { x: 0.3, y: 0.3, w: 2, h: 1 } },
      { kind: "planta", box: { x: gx - 1.3, y: 0.3, w: 1, h: 1 } },
      { kind: "planta", box: { x: 0.3, y: gy - 1.3, w: 1, h: 1 } },
      // El **archivador**, contra la pared izquierda: de ahí sale la carpeta de cada tarea, ahí se guarda la que se
      // termina, ahí deja Vos las de la orden y ahí queda el informe final. Para el juego es «la mesa» (`mesa`): así
      // se llamaba el mueble donde antes se dejaba todo eso, y lo que lo busca (el cartel de la orden, el informe, el
      // toque) lo encuentra con ese nombre
      { kind: "mesa", box: { x: 0.25, y: 10.6, w: 0.62, h: 1.92 } },
      // La sala de reuniones, a la derecha de los puestos: su mesa larga y la pantalla de la presentación
      { kind: "mesa-sala", box: { x: gx - 3.1 - 1.95, y: Y0 + 3.2 - 0.7, w: 3.9, h: 1.4 } },
      // El entrepiso de la sala de reuniones: sus bordes (no se cruzan: se sube solo por la escalera, que queda libre)
      ...mezzanineEdges(gx).map((box) => ({ kind: "borde", box }) as Furniture),
      { kind: "pizarra-sala", box: { x: gx - 3.1 - 2.95, y: Y0 + 3.2 - 0.8, w: 0.4, h: 1.6 } },
    ],
    wall,
    chargers,
    door: { x: doorFrom + 1.5, y: 1.4 },
    board: { x: boardFrom + 5, y: 1.4 },
    rack: { x: 1.8, y: 1.8 },
  };
  if (zones) room.zones = zones;
  return { room, desks, cols };
}

// ── La cocina ────────────────────────────────────────────────────────────────────────────────────────────────────
// En la oficina clara el equipo no se carga: descansa en la **cocina**, una franja que se suma adelante de la sala.
// Contra la pared izquierda, la heladera, la mesada (con la cafetera, la pileta y el microondas), el dispenser y las dos
// máquinas expendedoras (gaseosas y snacks); después,
// a lo ancho, un desayunador con banquetas, mesas con sillas, un sillón y un lugar para charlar parados (y se repite
// mientras entre). Cada **lugar** dice qué se hace ahí; quien descansa elige uno libre y cada tanto cambia a otro: se
// hace un café, saca algo de la heladera y lo come, se sienta, charla con quien tenga al lado. El dibujo (`draw.ts`)
// pone la animación de cada lugar y abre la heladera o enciende la cafetera cuando alguien las usa.

/** Cuántas baldosas suma la cocina adelante de la sala. */
export const KITCHEN_DEPTH = 10.5;

export type KitchenSpotKind = "cafe" | "heladera" | "micro" | "agua" | "gaseosa" | "snack" | "barra" | "mesa" | "sillon" | "charla" | "juego" | "libros" | "lectura";
/**
 * Un lugar de la cocina. `face`: hacia dónde mira quien está ahí — `front` hacia la cámara por la izquierda (+y),
 * `right` hacia la cámara por la derecha (+x), `left` de espaldas hacia la pared izquierda (−x), `back` de espaldas
 * hacia el fondo (−y: los que juegan, mirando la tele). `mate`: el lugar de quien le queda al lado para charlar (su índice).
 * `shelf`: en una biblioteca, cuál es (su índice entre los muebles): a esa le falta el libro mientras alguien lo tiene.
 */
export type KitchenSpot = { x: number; y: number; kind: KitchenSpotKind; face: "front" | "right" | "left" | "back"; mate?: number; shelf?: number };
export type KitchenItemKind = "heladera" | "mesada" | "dispenser" | "desayunador" | "banqueta" | "mesa" | "silla" | "sillon" | "mesita" | "planta" | "tv" | "sillon-juegos" | "gaseosas" | "snacks" | "biblioteca" | "biblioteca-frente" | "sillon-lectura" | "mesita-lectura" | "lampara" | "alfombra";
/** Un mueble de la cocina: por dónde se lo ubica (`x`, `y`), si mira a la derecha (`flip`) y, si no se atraviesa, su lugar en el piso. */
export type KitchenItem = { kind: KitchenItemKind; x: number; y: number; flip?: boolean; solid?: boolean; box: Box };
export type Kitchen = {
  /** Dónde empieza (la `gy` de la sala sin la cocina). */
  y0: number;
  items: KitchenItem[];
  spots: KitchenSpot[];
  /** El lugar de cada uno (por su clave), desde cuándo está ahí y cuándo cambia a otro. */
  at: Record<string, number>;
  since: Record<string, number>;
  next: Record<string, number>;
};

/** Arma la cocina para una sala de `gx` de ancho que termina en `y0`. */
export function layoutKitchen(gx: number, y0: number): Pick<Kitchen, "items" | "spots"> {
  const items: KitchenItem[] = [];
  const spots: KitchenSpot[] = [];
  const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
  // Contra la pared izquierda: heladera, mesada (cafetera atrás, microondas adelante) y dispenser
  items.push({ kind: "heladera", x: 0.5, y: y0 + 0.75, solid: true, box: box(0.05, y0 + 0.3, 0.9, 0.9) });
  spots.push({ x: 1.45, y: y0 + 0.75, kind: "heladera", face: "left" });
  items.push({ kind: "mesada", x: 0.42, y: y0 + 3.0, solid: true, box: box(0.05, y0 + 1.4, 0.8, 3.2) });
  spots.push({ x: 1.35, y: y0 + 1.95, kind: "cafe", face: "left" });
  spots.push({ x: 1.35, y: y0 + 4.05, kind: "micro", face: "left" });
  items.push({ kind: "dispenser", x: 0.4, y: y0 + 5.2, solid: true, box: box(0.1, y0 + 4.95, 0.6, 0.5) });
  spots.push({ x: 1.2, y: y0 + 5.2, kind: "agua", face: "left" });
  // Las máquinas expendedoras: la de gaseosas y la de snacks
  items.push({ kind: "gaseosas", x: 0.45, y: y0 + 6.2, solid: true, box: box(0.05, y0 + 5.75, 0.8, 0.9) });
  spots.push({ x: 1.4, y: y0 + 6.2, kind: "gaseosa", face: "left" });
  items.push({ kind: "snacks", x: 0.45, y: y0 + 7.3, solid: true, box: box(0.05, y0 + 6.85, 0.8, 0.9) });
  spots.push({ x: 1.4, y: y0 + 7.3, kind: "snack", face: "left" });
  items.push({ kind: "planta", x: 0.5, y: y0 + 8.4, solid: true, box: box(0.2, y0 + 8.1, 0.6, 0.6) });
  // El rincón de lectura, en la esquina de adelante (la que queda libre): dos bibliotecas altas en L —una al fondo, de
  // frente, y otra a la izquierda, mirando a la derecha—, abiertas hacia la cámara para que nada tape a quien lee. En
  // el medio, una alfombra con dos sillones en ángulo, mirando hacia ella (uno de frente, desde el fondo, y otro desde
  // la izquierda, mirando a la derecha), una mesita en el medio y la lámpara de pie en la esquina entre los dos, fuera de
  // la alfombra. Quien descansa saca un libro (parado de espaldas) y se sienta a leerlo; a los sillones se llega solo
  // desde una biblioteca: nadie se sienta a leer sin libro (`kitchenTick`)
  const nx = Math.max(1.8, gx - 6.6);
  const ny = y0 + 6.2;
  items.push({ kind: "alfombra", x: nx + 3.4, y: ny + 3.15, box: box(nx + 2.2, ny + 2.05, 2.4, 2.2) });
  items.push({ kind: "biblioteca-frente", x: nx + 4.2, y: ny + 0.2, solid: true, box: box(nx + 3.1, ny, 2.2, 0.4) });
  spots.push({ x: nx + 4.2, y: ny + 1.1, kind: "libros", face: "back", shelf: items.length - 1 });
  items.push({ kind: "biblioteca", x: nx + 0.2, y: ny + 1.9, solid: true, box: box(nx + 0.02, ny + 0.8, 0.4, 2.2) });
  spots.push({ x: nx + 1.2, y: ny + 1.9, kind: "libros", face: "left", shelf: items.length - 1 });
  items.push({ kind: "planta", x: nx + 0.3, y: ny + 0.3, solid: true, box: box(nx, ny, 0.6, 0.6) });
  items.push({ kind: "planta", x: nx + 2.4, y: ny + 0.4, solid: true, box: box(nx + 2.1, ny + 0.1, 0.6, 0.6) });
  items.push({ kind: "sillon-lectura", x: nx + 3.55, y: ny + 2.4, box: box(nx + 3.1, ny + 1.95, 0.9, 0.3) });
  spots.push({ x: nx + 3.55, y: ny + 2.4, kind: "lectura", face: "front" });
  items.push({ kind: "sillon-lectura", x: nx + 2.45, y: ny + 3.5, flip: true, box: box(nx + 2.0, ny + 3.05, 0.3, 0.9) });
  spots.push({ x: nx + 2.45, y: ny + 3.5, kind: "lectura", face: "right" });
  items.push({ kind: "mesita-lectura", x: nx + 3.6, y: ny + 3.6, solid: true, box: box(nx + 3.35, ny + 3.35, 0.5, 0.5) });
  items.push({ kind: "lampara", x: nx + 2.05, y: ny + 2.0, solid: true, box: box(nx + 1.9, ny + 1.85, 0.3, 0.3) });
  const mate = (a: number, b: number) => {
    spots[a].mate = b;
    spots[b].mate = a;
  };
  // Una mesa redonda: una silla atrás (de frente) y otra a la izquierda (mirando a la derecha)
  const table = (cx: number, cy: number) => {
    items.push({ kind: "mesa", x: cx, y: cy, solid: true, box: box(cx - 0.4, cy - 0.4, 0.8, 0.8) });
    items.push({ kind: "silla", x: cx, y: cy - 0.95, box: box(cx - 0.2, cy - 1.15, 0.4, 0.4) });
    items.push({ kind: "silla", x: cx - 0.95, y: cy, flip: true, box: box(cx - 1.15, cy - 0.2, 0.4, 0.4) });
    spots.push({ x: cx, y: cy - 0.95, kind: "mesa", face: "front" });
    spots.push({ x: cx - 0.95, y: cy, kind: "mesa", face: "right" });
    mate(spots.length - 2, spots.length - 1);
  };
  // El sillón de dos cuerpos (de frente), con su mesita adelante
  const sofa = (sx: number, sy: number) => {
    items.push({ kind: "sillon", x: sx, y: sy, box: box(sx - 0.95, sy - 0.45, 1.9, 0.3) });
    items.push({ kind: "mesita", x: sx, y: sy + 1.1, solid: true, box: box(sx - 0.45, sy + 0.85, 0.9, 0.5) });
    spots.push({ x: sx - 0.42, y: sy, kind: "sillon", face: "front" });
    spots.push({ x: sx + 0.42, y: sy, kind: "sillon", face: "front" });
    mate(spots.length - 2, spots.length - 1);
  };
  // Dos charlando parados
  const chat = (cx: number, cy: number) => {
    spots.push({ x: cx - 0.5, y: cy, kind: "charla", face: "right" });
    spots.push({ x: cx + 0.45, y: cy, kind: "charla", face: "front" });
    mate(spots.length - 2, spots.length - 1);
  };
  // El rincón de juegos: la tele con la consola y, enfrente, un sillón donde se sientan dos a jugar (de espaldas)
  const games = (cx: number, cy: number) => {
    items.push({ kind: "tv", x: cx, y: cy, solid: true, box: box(cx - 0.85, cy - 0.25, 1.7, 0.5) });
    items.push({ kind: "sillon-juegos", x: cx, y: cy + 2.0, box: box(cx - 0.95, cy + 2.15, 1.9, 0.3) });
    // (sentados contra el respaldo, que es lo que se ve del sillón desde atrás)
    spots.push({ x: cx - 0.42, y: cy + 2.15, kind: "juego", face: "back" });
    spots.push({ x: cx + 0.42, y: cy + 2.15, kind: "juego", face: "back" });
    mate(spots.length - 2, spots.length - 1);
  };
  // (va en lo que sobra de ancho después de los módulos; si no sobra, en el primer módulo, en vez de los que charlan)
  let end = 3;
  while (end + 8.5 <= gx) end += 9.5;
  const spare = end + 3 <= gx - 0.4;
  // A lo ancho, módulos de 9 baldosas: el desayunador con cuatro banquetas (los que se sientan quedan del lado de
  // atrás, de frente), dos mesas, el sillón y una pareja charlando
  let x0 = 3;
  for (; x0 + 8.5 <= gx; x0 += 9.5) {
    items.push({ kind: "desayunador", x: x0 + 2, y: y0 + 1.95, solid: true, box: box(x0, y0 + 1.65, 4, 0.6) });
    const first = spots.length;
    for (let i = 0; i < 4; i++) {
      items.push({ kind: "banqueta", x: x0 + 0.5 + i, y: y0 + 1.2, box: box(x0 + 0.3 + i, y0 + 1.0, 0.4, 0.4) });
      spots.push({ x: x0 + 0.5 + i, y: y0 + 1.2, kind: "barra", face: "front" });
    }
    mate(first, first + 1);
    mate(first + 2, first + 3);
    table(x0 + 1.2, y0 + 4.6);
    table(x0 + 3.6, y0 + 4.6);
    sofa(x0 + 6.6, y0 + 1.5);
    if (!spare && x0 === 3) games(x0 + 6.6, y0 + 3.6);
    else chat(x0 + 6.6, y0 + 4.7);
    items.push({ kind: "planta", x: x0 + 8.4, y: y0 + 0.7, solid: true, box: box(x0 + 8.1, y0 + 0.4, 0.6, 0.6) });
  }
  // Lo que sobra de ancho no queda vacío: de a 3,4 baldosas, un sillón atrás con una mesa adelante, o una mesa atrás
  // con dos charlando adelante
  for (let i = 0; x0 + 3 <= gx - 0.4; x0 += 3.4, i++) {
    if (i === 0) games(x0 + 1.5, y0 + 2.6);
    else if (i % 2 === 0) {
      sofa(x0 + 1.5, y0 + 1.5);
      table(x0 + 1.9, y0 + 4.9);
    } else {
      table(x0 + 1.9, y0 + 2.2);
      chat(x0 + 1.5, y0 + 4.8);
    }
  }
  return { items, spots };
}

/**
 * Suma (o saca) la cocina de la sala: el piso crece `KITCHEN_DEPTH` baldosas hacia adelante y quien descansa lo hace
 * ahí. Lo llama la pantalla según el estilo con que se dibuja (la oficina clara la tiene; la de siempre, no).
 */
export function setKitchen(world: OfficeWorld, on: boolean) {
  if (on === Boolean(world.kitchen)) return;
  const room = world.room;
  if (on) {
    const y0 = room.gy;
    world.kitchen = { y0, ...layoutKitchen(room.gx, y0), at: {}, since: {}, next: {} };
    room.gy = y0 + KITCHEN_DEPTH;
  } else {
    const k = world.kitchen!;
    room.gy = k.y0;
    world.kitchen = null;
    // Los que estaban en la cocina, que ya no está: a su base de carga
    for (const a of world.actors) if (a.y > k.y0 - 0.2 && !a.away) {
      Object.assign(a, chargerOf(world, a));
      a.path = [];
    }
  }
  grids.delete(room);
  world.version++;
}

/** El lugar de la cocina de un agente: el que ya tiene o, si no, uno libre (siempre el mismo orden para el mismo agente). */
function kitchenSpotOf(world: OfficeWorld, a: Actor): Pt {
  const k = world.kitchen!;
  let i = k.at[a.key];
  if (i === undefined || !k.spots[i]) {
    // Los primeros en quedar libres van derecho al rincón de juegos (así la tele se prende enseguida); el siguiente, a
    // buscar un libro si nadie está leyendo (así el rincón de lectura se ve en uso); los demás, a un lugar libre cualquiera
    const taken = new Set(world.actors.filter((x) => x !== a && !x.away).map((x) => k.at[x.key]));
    const game = k.spots.findIndex((s, j) => s.kind === "juego" && !taken.has(j));
    i = game >= 0 ? game : (libraryFor(world, a) ?? freeKitchenSpot(world, a, seed(a.key)));
    k.at[a.key] = i;
  }
  return { x: k.spots[i].x, y: k.spots[i].y };
}

/**
 * La biblioteca libre a la que va quien descansa, si nadie está leyendo ni yendo a buscar un libro y queda un sillón
 * de lectura libre (si no, `null`): así siempre hay uno leyendo mientras haya quien descansa, sin que se junten todos.
 */
function libraryFor(world: OfficeWorld, a: Actor): number | null {
  const k = world.kitchen!;
  const others = world.actors.filter((x) => x !== a && !x.away);
  if (others.some((x) => x.book || k.spots[k.at[x.key]]?.kind === "libros" || k.spots[k.at[x.key]]?.kind === "lectura")) return null;
  const taken = new Set(others.map((x) => k.at[x.key]));
  if (!k.spots.some((s, j) => s.kind === "lectura" && !taken.has(j))) return null;
  const i = k.spots.findIndex((s, j) => s.kind === "libros" && !taken.has(j) && j !== k.at[a.key]);
  return i >= 0 ? i : null;
}

function freeKitchenSpot(world: OfficeWorld, a: Actor, from: number): number {
  const k = world.kitchen!;
  const n = k.spots.length;
  const taken = new Set(world.actors.filter((x) => x !== a && !x.away).map((x) => k.at[x.key]));
  for (let j = 0; j < n; j++) {
    // (de a 7: así no van todos al vecino, se reparten por la cocina)
    const i = (from + j * 7) % n;
    // (a los sillones de lectura se llega solo con un libro: desde la biblioteca)
    if (!taken.has(i) && i !== k.at[a.key] && k.spots[i].kind !== "lectura") return i;
  }
  return from % n;
}

/** ¿Está descansando en su lugar de la cocina? (Y el lugar.) */
export function kitchenAt(world: OfficeWorld, a: Actor): { spot: KitchenSpot; index: number; since: number } | null {
  const k = world.kitchen;
  if (!k || a.away || a.path.length || a.state !== "idle") return null;
  const i = k.at[a.key];
  const spot = i === undefined ? null : k.spots[i];
  if (!spot || Math.hypot(a.x - spot.x, a.y - spot.y) > 0.05) return null;
  return { spot, index: i, since: k.since[a.key] ?? world.t };
}

/** Cada cuánto cambia de lugar quien descansa en la cocina (entre uno y otro, según el agente). */
const KITCHEN_STAY_MS = [14_000, 30_000];
/** Lo que tarda en elegir y sacar un libro de la biblioteca (la animación de usar algo de espaldas). */
export const BOOK_PICK_MS = 2_800;

/** Quien descansa en la cocina: anota cuándo llegó a su lugar y, pasado un rato, va a otro libre. `true` si lo movió. */
function kitchenTick(world: OfficeWorld, a: Actor): boolean {
  const k = world.kitchen;
  if (!k) return false;
  const here = kitchenAt(world, a);
  if (!here) {
    delete k.since[a.key];
    return false;
  }
  if (k.since[a.key] === undefined) {
    k.since[a.key] = world.t;
    const stay = KITCHEN_STAY_MS[0] + ((seed(a.key) + here.index * 977) % (KITCHEN_STAY_MS[1] - KITCHEN_STAY_MS[0]));
    // En la biblioteca, solo lo que tarda en elegir y sacar el libro; leyendo, un rato más largo que en otro lado
    k.next[a.key] = world.t + (here.spot.kind === "libros" ? BOOK_PICK_MS : here.spot.kind === "lectura" ? stay * 1.5 : stay);
  }
  // (con la sesión parada cada uno se queda donde está; salvo quien sacó un libro, que se lo lleva a un sillón)
  if (world.t < (k.next[a.key] ?? 0) || (world.status !== "running" && here.spot.kind !== "libros")) return false;
  // Sacó un libro: va con él a un sillón libre (si están los dos ocupados, lo deja y hace otra cosa)
  let i = -1;
  if (here.spot.kind === "libros") {
    const taken = new Set(world.actors.filter((x) => x !== a && !x.away).map((x) => k.at[x.key]));
    i = k.spots.findIndex((s, j) => s.kind === "lectura" && !taken.has(j));
    a.book = i >= 0;
    a.bookFrom = a.book ? here.spot.shelf : undefined;
  } else {
    a.book = false;
    a.bookFrom = undefined;
    // (si nadie está leyendo, va a buscar un libro; quien termina de leer, no: le deja el turno a otro)
    if (here.spot.kind !== "lectura") i = libraryFor(world, a) ?? -1;
  }
  if (i < 0) i = freeKitchenSpot(world, a, here.index + 1 + (seed(a.key) % 5));
  if (i === here.index) return false;
  k.at[a.key] = i;
  delete k.since[a.key];
  go(a, { kind: "go", to: { x: k.spots[i].x, y: k.spots[i].y } });
  a.idleSince = Number.POSITIVE_INFINITY;
  return true;
}

// ── Caminos ──────────────────────────────────────────────────────────────────────────────────────────────────────
// Una grilla de medias baldosas con lo que no se puede atravesar (puestos y muebles), y el camino más corto con pocas
// vueltas (cada vuelta cuesta un poco más, así no zigzaguea). Las salas son chicas: alcanza con esto.

const CELL = 0.5;
const grids = new WeakMap<Room, { cols: number; rows: number; blocked: Uint8Array }>();

function gridOf(world: OfficeWorld) {
  const room = world.room;
  let g = grids.get(room);
  if (g) return g;
  const cols = Math.ceil(room.gx / CELL);
  const rows = Math.ceil(room.gy / CELL);
  const blocked = new Uint8Array(cols * rows);
  const boxes = [...room.furniture.map((f) => f.box), ...world.desks.map((d) => ({ x: d.x, y: d.y, w: 2, h: 2 })), ...(world.kitchen?.items ?? []).filter((it) => it.solid).map((it) => it.box)];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * CELL;
      const y = (r + 0.5) * CELL;
      if (boxes.some((b) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h)) blocked[r * cols + c] = 1;
    }
  g = { cols, rows, blocked };
  grids.set(room, g);
  return g;
}

/** Camino de `from` a `to` sin atravesar puestos ni muebles (las esquinas, y al final `to`). */
export function route(world: OfficeWorld, from: Pt, to: Pt): Pt[] {
  const g = gridOf(world);
  const cell = (p: Pt) => {
    const c = Math.min(g.cols - 1, Math.max(0, Math.floor(p.x / CELL)));
    const r = Math.min(g.rows - 1, Math.max(0, Math.floor(p.y / CELL)));
    return r * g.cols + c;
  };
  const start = cell(from);
  const goal = cell(to);
  if (start === goal) return [{ ...to }];
  // Dijkstra sobre (celda, dirección) con una cola de prioridad chiquita
  const DIRS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const n = g.cols * g.rows;
  const dist = new Float64Array(n * 4).fill(Infinity);
  const prev = new Int32Array(n * 4).fill(-1);
  const heap: [number, number][] = [];
  const push = (d: number, s: number) => {
    heap.push([d, s]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const free = (c: number) => c === start || c === goal || !g.blocked[c];
  for (let d = 0; d < 4; d++) {
    dist[start * 4 + d] = 0;
    push(0, start * 4 + d);
  }
  let end = -1;
  while (heap.length) {
    const [d0, s] = pop();
    if (d0 > dist[s]) continue;
    const c = s >> 2;
    if (c === goal) {
      end = s;
      break;
    }
    const dir = s & 3;
    const cx = c % g.cols;
    const cy = (c - cx) / g.cols;
    for (let nd = 0; nd < 4; nd++) {
      const nx = cx + DIRS[nd][0];
      const ny = cy + DIRS[nd][1];
      if (nx < 0 || ny < 0 || nx >= g.cols || ny >= g.rows) continue;
      const nc = ny * g.cols + nx;
      if (!free(nc)) continue;
      const ns = nc * 4 + nd;
      const cost = d0 + 1 + (nd === dir ? 0 : 0.6);
      if (cost < dist[ns]) {
        dist[ns] = cost;
        prev[ns] = s;
        push(cost, ns);
      }
    }
  }
  // Sin camino (no debería pasar): derecho
  if (end < 0) return [{ ...to }];
  const cells: number[] = [];
  for (let s = end; s >= 0; s = prev[s]) cells.unshift(s >> 2);
  const center = (c: number): Pt => ({ x: ((c % g.cols) + 0.5) * CELL, y: (Math.floor(c / g.cols) + 0.5) * CELL });
  // Solo las esquinas: donde cambia la dirección
  const out: Pt[] = [];
  for (let i = 1; i < cells.length - 1; i++) {
    const a = cells[i - 1];
    const b = cells[i];
    const c = cells[i + 1];
    if (b - a !== c - b) out.push(center(b));
  }
  // La primera esquina, alineada con donde está (si no, haría una diagonal chiquita al salir)
  if (out.length) {
    const first = out[0];
    if (Math.abs(first.x - center(start).x) < 1e-9) first.x = from.x;
    else if (Math.abs(first.y - center(start).y) < 1e-9) first.y = from.y;
    const last = out[out.length - 1];
    if (Math.abs(last.x - center(goal).x) < 1e-9) last.x = to.x;
    else if (Math.abs(last.y - center(goal).y) < 1e-9) last.y = to.y;
  }
  out.push({ ...to });
  return out;
}

// ── Crear y actualizar ───────────────────────────────────────────────────────────────────────────────────────────

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Recorta un texto para un globito o el diario. */
export function short(text: string, max = 34): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1)}…` : one;
}

export function createWorld(run: OfficeRunInput): OfficeWorld {
  const world: OfficeWorld = {
    runId: run.id,
    title: str(run.order)?.split("\n")[0] ?? run.id,
    // Arranca "trabajando" y `syncRun` pasa al estado real (así una terminada abre festejando)
    status: "running",
    actors: [],
    desks: [],
    room: layoutRoom(0).room,
    layout: null,
    tasks: {},
    gate: null,
    questions: 0,
    taskInfo: {},
    rack: { state: "quiet", until: 0 },
    checks: { ok: 0, fail: 0 },
    gauge: { level: 0.3, alert: null, until: 0 },
    feed: [],
    fx: [],
    held: {},
    glow: {},
    deskNote: {},
    links: [],
    ripples: {},
    drone: null,
    lap: null,
    stages: { plan: [...(run.stages?.plan ?? [])], close: [...(run.stages?.close ?? [])], publish: [...(run.stages?.publish ?? [])] },
    boss: { x: 0, y: 0, path: [], plan: [], wait: 0, busy: false, anim: null, animUntil: 0, carrying: null, walkPhase: 0, dir: { x: 0, y: 1 }, at: null, reading: null, inside: false, doorOpen: false },
    table: { cubes: [], title: null, titleUntil: 0, report: false },
    boardNote: null,
    delivered: null,
    flight: null,
    entrance: 0,
    lastPlanner: null,
    trouble: null,
    t: 0,
    version: 0,
  };
  Object.assign(world.boss, bossDoorway(world));
  forming = null;
  for (const r of run.roles ?? []) {
    const a = ensureActor(world, r.id);
    a.tool = r.tool ?? null;
    a.model = r.model ?? null;
  }
  // El equipo ya está: la sala queda con esta disposición aunque después aparezcan copias en paralelo
  world.layout = forming ?? { zoned: Boolean(world.room.zones), gx: world.room.gx };
  forming = null;
  syncRun(world, run);
  return world;
}

/** Datos que vienen del `state.json` en cada lectura: pizarrón, aprobación pendiente, consultas, estado. */
export function syncRun(world: OfficeWorld, run: OfficeRunInput) {
  if (run.tasks) {
    const tasks: Record<string, string> = {};
    for (const [id, t] of Object.entries(run.tasks)) tasks[id] = t?.status ?? "pending";
    world.tasks = tasks;
    for (const [id, t] of Object.entries(run.tasks)) {
      const info = taskInfoOf(world, id);
      info.title = str(t?.title) ?? info.title;
      info.role = str(t?.role) ?? info.role;
      if (typeof t?.verified === "boolean") info.verified = t.verified;
      if (t?.skipped === true) info.skipped = true;
    }
  }
  if (typeof run.pendingQuestions === "number") {
    world.questions = run.pendingQuestions;
    // Ninguna consulta espera respuesta: nadie queda con la mano levantada (pasa si se contestó con la sesión detenida)
    if (run.pendingQuestions === 0) for (const a of world.actors) a.asking = 0;
  }
  if (run.stages) {
    world.stages.plan = run.stages.plan ?? world.stages.plan;
    world.stages.close = run.stages.close ?? world.stages.close;
    world.stages.publish = run.stages.publish ?? world.stages.publish;
  }
  // Por `setStatus`, así una sesión que ya terminó abre con el equipo festejando
  if (run.status && run.status !== world.status) setStatus(world, run.status, true);
  if (run.gate !== undefined) {
    if (run.gate && !world.gate) openGate(world, run.gate.key ?? null, run.gate.message ?? L`Espera tu aprobación`, true);
    if (!run.gate && world.gate) closeGate(world, null, true);
  }
  world.version++;
}

/** La disposición que va tomando la sala mientras `createWorld` suma al equipo (ver `addDesk`). */
let forming: RoomLayout | null = null;

function addDesk(world: OfficeWorld, owner: string): number {
  world.desks.push({ x: 0, y: 0, seat: { x: 0, y: 0 }, owner });
  // La zona de cada puesto (equipos grandes): la del rol de su dueño (una copia en paralelo, «rol·2», la de su rol)
  const keys = world.desks.map((d) => zoneKeyOf(world.stages, (d.owner ?? "").split("·")[0]));
  // Un mundo guardado antes de que existiera la disposición fija: se queda con la sala que ya tiene
  if (world.layout === undefined) world.layout = { zoned: Boolean(world.room.zones), gx: world.room.gx };
  const { room, desks, cols } = layoutRoom(world.desks.length, keys, world.layout ?? undefined);
  // Mientras se arma el equipo (`createWorld`), la sala toma la forma que le corresponde: se anota para fijarla al terminar
  if (world.layout === null) forming = { zoned: Boolean(room.zones), cols, gx: room.gx };
  world.room = room;
  // (la sala es otra: si tenía la cocina, se le vuelve a sumar adelante)
  if (world.kitchen) {
    world.kitchen = null;
    setKitchen(world, true);
  }
  world.desks.forEach((d, i) => Object.assign(d, desks[i]));
  // Los que estaban sentados siguen en su silla (el escritorio pudo moverse al sumarse otro)
  for (const a of world.actors) if (!a.path.length && !a.plan.length && homeOf(world, a) === "seat") Object.assign(a, world.desks[a.desk].seat);
  return world.desks.length - 1;
}

function ensureActor(world: OfficeWorld, key: string, role = key): Actor {
  let a = world.actors.find((x) => x.key === key);
  if (a) return a;
  const desk = addDesk(world, key);
  const seat = world.desks[desk].seat;
  a = {
    key,
    role,
    desk,
    x: seat.x,
    y: seat.y,
    state: "idle",
    tool: null,
    model: null,
    task: null,
    step: null,
    last: null,
    asking: 0,
    bubble: null,
    carrying: null,
    carryKind: "task",
    phase: null,
    away: false,
    fade: null,
    // Una copia en paralelo aparece con un destello (en el teletransportador, ver `arriveByPortal`)
    spawn: key !== role ? world.t : null,
    meeting: null,
    toolFx: null,
    sleepUntil: null,
    alarm: 0,
    lastTalk: { t: -1e9, text: "" },
    aside: false,
    path: [],
    plan: [],
    wait: 0,
    idleSince: world.t,
    facing: "front",
    walkPhase: 0,
    chatting: false,
    chatWork: false,
  };
  // El rol en paralelo hereda la herramienta del principal
  const main = world.actors.find((x) => x.role === role);
  if (main) {
    a.tool = main.tool;
    a.model = main.model;
  }
  world.actors.push(a);
  if (key !== role) arriveByPortal(world, a);
  return a;
}

/**
 * Una copia en paralelo no aparece en su puesto: llega por el teletransportador del rincón, con su destello, y camina
 * a su lugar (lo que le toque hacer, como ir al pizarrón, sale desde ahí). Al armar lo que ya pasó, sin animar, queda en
 * su puesto.
 */
function arriveByPortal(world: OfficeWorld, a: Actor) {
  if (instantNow) return;
  Object.assign(a, portalOf(world));
  a.arrive = true;
  // Se materializa en el haz (la segunda mitad del teletransporte) y recién ahí camina
  a.beam = world.t - BEAM_MS / 2;
}

/** Una copia que se había desvanecido vuelve a su puesto (con su destello). */
function comeBack(world: OfficeWorld, a: Actor) {
  a.away = false;
  a.fade = null;
  a.spawn = world.t;
  a.state = "idle";
  Object.assign(a, world.desks[a.desk].seat);
  arriveByPortal(world, a);
}

/** De los robots de un rol (`mine`), el que venía con esa tarea y no está en otra: el que la tiene o el que la trabajó último. */
function sameWorker(world: OfficeWorld, mine: Actor[], task: string): Actor | null {
  const holder = world.taskInfo[task]?.holder ?? null;
  const free = (a: Actor) => a.state !== "work" || a.chatWork || a.task === task;
  return mine.find((a) => a.key === holder && free(a)) ?? mine.find((a) => a.task === task && free(a)) ?? null;
}

/**
 * El robot de un rol que tiene que ver con una tarea, para lo que pasa **entre** roles (una consulta, su respuesta, una
 * devolución): el que tiene la tarea o la está trabajando; si no, uno del rol que esté en la oficina. Con copias en
 * paralelo no alcanza con «el primero del rol»: la consulta salía de un puesto y el que esperaba estaba en otro.
 */
export function actorOf(world: OfficeWorld, role: string | null, task: string | null): Actor | null {
  if (!role) return null;
  const mine = world.actors.filter((a) => a.role === role);
  const holder = task ? (world.taskInfo[task]?.holder ?? null) : null;
  return (
    (task ? mine.find((a) => !a.away && a.task === task && a.state === "work") : undefined) ??
    (holder ? mine.find((a) => !a.away && a.key === holder) : undefined) ??
    (task ? mine.find((a) => !a.away && a.task === task) : undefined) ??
    mine.find((a) => !a.away && a.state === "work") ??
    mine.find((a) => !a.away) ??
    mine[0] ??
    null
  );
}

/** El robot de una punta de una consulta o devolución pendiente: el que quedó anotado; si no (lo guardado antes), el del rol. */
export function linkActor(world: OfficeWorld, l: PendingLink, end: "from" | "to"): Actor | null {
  const key = end === "from" ? l.fromKey : l.toKey;
  const role = end === "from" ? l.from : l.to;
  return (key ? world.actors.find((a) => a.key === key) : null) ?? actorOf(world, role, l.task);
}

/** El personaje de un rol para un paso: el que ya tiene ese paso o tarea, uno libre del rol, o uno nuevo en paralelo. */
function actorFor(world: OfficeWorld, role: string, step: number | null, task: string | null, starting = false): Actor {
  const mine = world.actors.filter((a) => a.role === role);
  const exact = mine.find((a) => (step !== null && a.step === step) || (task !== null && a.task === task && a.state === "work"));
  if (exact) return exact;
  // La tarea sigue con quien la tenía (hizo una consulta y le contestaron, se la devolvieron para corregir): si no, con
  // copias en paralelo el paso siguiente lo tomaba el primer robot libre del rol, y el trabajo «saltaba» de puesto
  const same = task === null ? null : sameWorker(world, mine, task);
  if (same && (!same.away || starting)) {
    if (same.away) comeBack(world, same);
    return same;
  }
  // Al armar lo que ya pasó (sin animar) las copias se desvanecen al instante: la tarea sigue siendo de la que la
  // tenía, aunque no esté (si no, todo quedaba a nombre del primer robot del rol y no del que la trabajó)
  if (same && instantNow) return same;
  if (!starting && mine.length) return mine.find((a) => a.state === "work") ?? mine[0];
  // Libre: sin un paso de la sesión (el que trabaja solo por un chat también cuenta como libre). Primero los que están
  // en la oficina; si no, una copia que se había desvanecido vuelve (con su destello), así la sala no crece de más
  const free = mine.find((a) => !a.away && (a.state !== "work" || a.chatWork)) ?? mine.find((a) => a.away);
  if (free) {
    if (free.away) comeBack(world, free);
    return free;
  }
  if (!mine.length) return ensureActor(world, role);
  return ensureActor(world, `${role}·${mine.length + 1}`, role);
}

function say(world: OfficeWorld, a: Actor, text: string, tone: Tone = "info", ms = BUBBLE_MS) {
  a.bubble = { text: short(text), until: world.t + ms, tone, from: world.t };
}

/** El detalle de una tarea (lo crea vacío la primera vez). */
export function taskInfoOf(world: OfficeWorld, id: string): TaskInfo {
  world.taskInfo[id] ??= { title: null, role: null, verified: null, log: [], workers: [], returns: 0, skipped: false, holder: null };
  return world.taskInfo[id];
}

/** La columna en la que se dibuja la tarjeta: la anterior mientras un robot va a moverla, si no la de su estado. */
export function shownStatus(world: OfficeWorld, id: string): string {
  const h = world.held[id];
  return h && h.until > world.t ? h.status : (world.tasks[id] ?? "pending");
}

/** Hace brillar una tarjeta un momento (al moverse de columna). */
function glowCard(world: OfficeWorld, id: string, status: string) {
  world.glow[id] = { until: world.t + 1600, color: status === "done" ? "#4ade80" : status === "blocked" ? "#ff6b6b" : status === "running" ? "#7cc4ff" : "#f6d365" };
}

/** Cuánto se queda Vos leyendo una tarjeta. */
const READ_MS = 4000;

/**
 * Una tarjeta llegó a «Hechas» o «Trabadas»: brilla. Si quedó **trabada**, Vos va al pizarrón, la lee un ratito
 * (globito con el texto «cargando») y vuelve a lo suyo; si ya iba a leer otra, lee las dos en la misma ida. Con una
 * **hecha** ya no va.
 */
function cardSettled(world: OfficeWorld, task: string, status: "done" | "blocked") {
  glowCard(world, task, status);
  // Tarea cerrada: alcanza con que su tarjeta pase a «Hechas» (antes quedaban papelitos en el piso y salía una
  // aspiradora a barrerlos: era demasiado). Vos no va al pizarrón por cada tarea hecha; a una trabada sí: esa
  // necesita que la miren
  if (status === "done") return;
  const b = world.boss;
  // Tomaste el control de un paso: Vos está en ese puesto, no se levanta
  if (b.at) return;
  const pending = b.plan.find((p) => p.kind === "read");
  if (pending && pending.kind === "read") {
    pending.task = task;
    pending.status = status;
    return;
  }
  const board = world.room.board;
  bossDo(world, [{ kind: "go", to: { x: board.x + 1.7, y: board.y + 0.4 } }, { kind: "read", task, status, ms: READ_MS }]);
}

/** Delante del pizarrón: cada robot en su lugar (así no se encimen si van varios a la vez). */
function boardSpot(world: OfficeWorld, a: Actor): Pt {
  const i = Math.max(0, world.actors.indexOf(a));
  return { x: world.room.board.x + ((i % 5) - 2) * 0.7, y: world.room.board.y };
}

/**
 * ¿El robot puede salir a caminar ahora? No si ya va a algún lado, si está trabajando en otra cosa o si se fue (una
 * copia desvanecida). Así una animación nueva nunca le corta otra a la mitad: si no puede, se muestra sin caminar.
 */
function canWalk(a: Actor, task: string | null = null): boolean {
  if (a.away || a.path.length || a.plan.length) return false;
  if (a.state === "work" && a.task !== task) return false;
  return a.state !== "door";
}

/**
 * ¿Está en una punta de una consulta sin responder o de una devolución sin corregir? Mientras siga pendiente **se
 * queda en su puesto**: quien preguntó, quien tiene que contestar, quien devolvió y quien corrige. Si no, una copia en
 * paralelo se desvanecía al terminar su paso y el hilo llegaba a un puesto vacío.
 */
function inPendingLink(world: OfficeWorld, a: Actor): boolean {
  return Boolean(world.links?.some((l) => l.done === null && (linkActor(world, l, "to") === a || (l.from !== null && linkActor(world, l, "from") === a))));
}

/** Una copia en paralelo sin nada que hacer se desvanece un rato después (su puesto queda apagado). */
function restAfter(a: Actor): PlanStep[] {
  // (Trabada no: se queda con su "!" para que se vea dónde está el problema)
  return a.key !== a.role && a.state === "idle" && !a.chatting ? [{ kind: "wait", ms: 2500 }, { kind: "vanish" }] : [];
}

/** Primera línea de un texto, corta (para los globitos). */
function firstLine(text: string | null): string | null {
  const l = text?.split("\n").map((x) => x.trim()).find(Boolean);
  return l ? short(l.replace(/[*`#>]/g, ""), 60) : null;
}

/**
 * `from` le lleva el cubo de la tarea a `to` (hasta al lado de su puesto), se lo da y vuelve. Si `from` no puede salir
 * ahora (ver `canWalk`), `to` solo avisa que lo recibió.
 */
/**
 * ¿Este pase va por el tubo del techo en vez de caminando? Siempre que quien lo manda está ocupado en otra cosa (no
 * puede ir); si no, se alternan: uno caminando, el siguiente por el tubo (el primero, caminando). Depende solo del orden
 * de los pases, así una sesión repetida se ve igual.
 */
export function byTube(world: OfficeWorld, from: Actor, to: Actor, task: string | null): boolean {
  if (from === to || from.desk === to.desk) return false;
  if (!canWalk(from, task)) return true;
  // Con zonas (equipo grande): a otra zona, o lejos, siempre por el tubo (cruzar media oficina caminando tarda mucho)
  if (world.room.zones && (zoneOfDesk(world, from.desk) !== zoneOfDesk(world, to.desk) || deskGap(world, from.desk, to.desk) > 10)) return true;
  world.tubeTurn = (world.tubeTurn ?? 0) + 1;
  return world.tubeTurn % 2 === 0;
}

/** La zona de un puesto (equipos grandes): el rectángulo donde está. */
export function zoneOfDesk(world: OfficeWorld, desk: number): Zone | null {
  const d = world.desks[desk];
  return (d && world.room.zones?.find((z) => d.x >= z.x0 && d.x < z.x1 && d.y >= z.y0 && d.y < z.y1)) || null;
}

/** Distancia entre dos puestos, en baldosas. */
function deskGap(world: OfficeWorld, a: number, b: number): number {
  const p = world.desks[a];
  const q = world.desks[b];
  return p && q ? Math.hypot(p.x - q.x, p.y - q.y) : 0;
}

/** Manda una cápsula por el tubo del techo del puesto de `from` al de `to` (tarda según la distancia). */
function sendTube(world: OfficeWorld, from: Actor, to: Actor, carry: Capsule["carry"], text: string) {
  const a = world.desks[from.desk];
  const b = world.desks[to.desk];
  const ms = Math.round(Math.max(1100, Math.min(2400, 700 + Math.hypot(a.x - b.x, a.y - b.y) * 110)));
  (world.tubes ??= []).push({ from: from.desk, to: to.desk, key: to.key, start: world.t, ms, carry, text, arrived: false });
}

function passCube(world: OfficeWorld, from: Actor, to: Actor, task: string | null, carry: CarryKind, text: string | null) {
  if (from === to) return;
  // Un pase rápido: sale disparado por el tubo del techo
  if (byTube(world, from, to, task)) {
    if (text && canWalk(from, task)) say(world, from, text, carry === "back" ? "warn" : "info");
    const back = carry === "back";
    sendTube(world, from, to, carry, back ? `Recibí la devolución de ${task ?? "la tarea"}` : `Recibí ${task ?? "el trabajo"}`);
    return;
  }
  const seat = world.desks[to.desk].seat;
  from.carrying = task ?? "trabajo";
  from.carryKind = carry;
  if (text) say(world, from, text, carry === "back" ? "warn" : "info");
  go(from, { kind: "go", to: { x: seat.x + 1, y: seat.y } }, { kind: "give", to: to.key, task }, { kind: "wait", ms: 700 }, { kind: "home" }, ...restAfter(from));
}

/** El robot que tiene ahora la tarea (el del cubo), si sigue en la oficina. */
function holderOf(world: OfficeWorld, task: string): Actor | null {
  const key = world.taskInfo[task]?.holder;
  return (key && world.actors.find((x) => x.key === key && !x.away)) || null;
}

/**
 * F5 · Un robot toma la tarea: va al pizarrón, toca la tarjeta (recién ahí pasa a «En curso»), sale con el cubo de la
 * tarea y vuelve a su puesto. Es el del rol que la empieza (si está ocupado en otra, una copia en paralelo).
 */
function takeTask(world: OfficeWorld, task: string, was: string) {
  const info = taskInfoOf(world, task);
  if (!info.role) return glowCard(world, task, "running");
  const a = actorFor(world, info.role, null, task, true);
  info.holder = a.key;
  if (!canWalk(a, task)) return glowCard(world, task, "running");
  a.state = "work";
  a.task = task;
  a.chatWork = false;
  a.meeting = null;
  world.held[task] = { status: was, until: world.t + 15000 };
  say(world, a, L`Me pongo con ${task}`, "info");
  // Primero pasa por el archivador a sacar la carpeta de la tarea; con ella va al pizarrón, toca su tarjeta y vuelve
  go(a, { kind: "go", to: cabinetOf(world).spot }, { kind: "file", ms: FILE_MS }, { kind: "pick", task, carry: "task" }, { kind: "go", to: boardSpot(world, a) }, { kind: "card", task }, { kind: "home" }, { kind: "drop" });
}

/**
 * F14 · Tarea hecha: el último que la tuvo lleva el cubo (verde) al pizarrón, lo mete en la tarjeta (que recién ahí
 * pasa a «Hechas») y vuelve. Si está ocupado o ya no está, la tarjeta solo se mueve con su brillo.
 */
function finishTask(world: OfficeWorld, task: string, was: string) {
  const a = holderOf(world, task);
  // Si estaba en el rack (verificando o integrando), de ahí va al pizarrón
  if (a && isAtRack(world, a)) a.meeting = null;
  if (!a || !canWalk(a, task)) return cardSettled(world, task, "done");
  const skipped = world.taskInfo[task]?.skipped;
  world.held[task] = { status: was, until: world.t + 15000 };
  a.carrying = task;
  a.carryKind = "done";
  go(
    a,
    { kind: "go", to: boardSpot(world, a) },
    { kind: "card", task },
    { kind: "say", text: skipped ? L`${task} salteada` : L`¡${task} hecha!`, tone: "ok" },
    // (y guarda su carpeta en el archivador)
    { kind: "go", to: cabinetOf(world).spot },
    { kind: "file", ms: FILE_MS },
    { kind: "drop" },
    { kind: "home" },
    ...restAfter(a),
  );
}

/** F14 · Tarea trabada: la tarjeta pasa a «Trabadas» en rojo y quien la tenía se queda con su "!" diciendo por qué. */
function blockTask(world: OfficeWorld, task: string, reason: string | null) {
  cardSettled(world, task, "blocked");
  const a = holderOf(world, task);
  if (!a) return;
  world.trouble = a.key;
  if (isAtRack(world, a)) {
    a.meeting = null;
    if (!a.path.length && !a.plan.length) go(a, { kind: "home" }, { kind: "drop" });
  }
  if (a.state !== "work" || a.task === task) {
    a.state = "blocked";
    a.task = task;
  }
  say(world, a, reason ? L`Trabada: ${reason}` : L`${task} quedó trabada`, "bad", 7000);
}

/**
 * Lo que manda la verificación o la integración a un robot (una devolución, una rama con conflictos): le llega
 * directo, con su globito. Antes lo llevaba un dron desde el rack; se sacó (era una cosa más moviéndose por la sala).
 */
function droneTo(world: OfficeWorld, to: Actor, carry: CarryKind, text: string) {
  say(world, to, text, carry === "back" ? "warn" : "info", 4000);
}

function log(world: OfficeWorld, ev: OfficeEvent, text: string, tone: Tone = "info", role: string | null = null) {
  const item = { at: str(ev.at), text, tone, role };
  world.feed.unshift(item);
  // Lo que es de una tarea también queda en su historial
  const task = str(ev.task);
  if (task) taskInfoOf(world, task).log.unshift(item);
}

/** Donde se para Vos: al lado de su puerta. */
export function bossHome(world: OfficeWorld): Pt {
  // En una videollamada con otra oficina: sentado a la mesa con su notebook, mirando la pantalla
  if (onCall(world)) return callSeat(world);
  // Con una reunión en la sala (una consulta de un agente, o te esperan para que apruebes), junto a la pantalla
  if (meetingOn(world)) return meetingRoomOf(world).host;
  return { x: world.room.door.x - 2.2, y: 1 };
}

// ── La sala de reuniones ───────────────────────────────────────────────────────────────────────────────────────────
// A la derecha de los puestos: una mesa larga con sus sillas y la pantalla de la presentación. Ahí se resuelve lo que
// necesita a la persona: el agente que te hace una **consulta** va a sentarse a esperarte y Vos entra y se para junto
// a la pantalla hasta que la respondés; y cuando **otra oficina viene a pedir algo** (`setVisit`), su Vos entra, se
// sienta, y Vos arma la reunión con los agentes que tienen que ver, hasta que se le da la respuesta.

/** Un lugar en la mesa: del lado del fondo (se sienta de frente) o del lado de adelante (de espaldas). */
export type MeetingSeat = Pt & { side: "far" | "near" };
export type MeetingRoom = { box: Box; table: Box; board: Pt; host: Pt; seats: MeetingSeat[]; /** El entrepiso (su losa) y la escalera por la que se sube. */ deck: Box; stairs: Box };

/**
 * La sala de reuniones está en un **entrepiso**: una losa elevada al fondo a la derecha, con baranda de vidrio, a la
 * que se sube por una escalera de frente. Cuánto se eleva (en píxeles del juego: lo usa el dibujo), y dónde están la
 * losa y la escalera en una sala de `gx` baldosas de ancho.
 */
export const MEZZ_H = 48;
const mezzDeck = (gx: number): Box => ({ x: gx - 6.5, y: Y0 + 1, w: 6, h: 5 });
const mezzStairs = (gx: number): Box => ({ x: gx - 6.5, y: Y0 + 6, w: 1.5, h: 3.5 });

/** Los bordes del entrepiso y de su escalera, como cajas que no se cruzan (van justo por fuera, a la medida de la cuadrícula de los caminos). */
function mezzanineEdges(gx: number): Box[] {
  const d = mezzDeck(gx);
  const s = mezzStairs(gx);
  return [
    { x: d.x - 0.5, y: d.y - 0.5, w: d.w + 1, h: 0.5 },
    { x: d.x - 0.5, y: d.y, w: 0.5, h: d.h },
    { x: d.x + d.w, y: d.y, w: 0.5, h: d.h },
    // (el frente, salvo donde llega la escalera)
    { x: s.x + s.w, y: d.y + d.h, w: d.w - s.w + 0.5, h: 0.5 },
    { x: s.x - 0.5, y: s.y, w: 0.5, h: s.h },
    { x: s.x + s.w, y: s.y + 0.5, w: 0.5, h: s.h - 0.5 },
  ];
}

/** A qué altura (píxeles del juego) está el piso en ese punto de la sala: 0 en la planta, `MEZZ_H` en el entrepiso y lo que corresponda en cada escalón. */
export function elevationAt(world: OfficeWorld, x: number, y: number): number {
  const d = mezzDeck(world.room.gx);
  if (x >= d.x - 0.01 && x <= d.x + d.w + 0.01 && y >= d.y - 0.01 && y <= d.y + d.h + 0.01) return MEZZ_H;
  const s = mezzStairs(world.room.gx);
  if (x >= s.x - 0.01 && x <= s.x + s.w + 0.01 && y > s.y && y <= s.y + s.h) return MEZZ_H * (1 - (y - s.y) / s.h);
  return 0;
}

/** La sala de reuniones: su alfombra, la mesa, la pantalla, dónde se para Vos y los asientos (primero el del medio del fondo: el de la visita). */
export function meetingRoomOf(world: OfficeWorld): MeetingRoom {
  const c = { x: world.room.gx - 3.1, y: Y0 + 3.2 };
  const seat = (dx: number, side: "far" | "near"): MeetingSeat => ({ x: c.x + dx, y: c.y + (side === "far" ? -1.15 : 1.15), side });
  return {
    // (la alfombra, sobre la losa del entrepiso)
    box: { x: c.x - 3.05, y: c.y - 1.95, w: 5.3, h: 4.1 },
    deck: mezzDeck(world.room.gx),
    stairs: mezzStairs(world.room.gx),
    table: { x: c.x - 1.95, y: c.y - 0.7, w: 3.9, h: 1.4 },
    board: { x: c.x - 2.75, y: c.y },
    // (en la cabecera de la mesa, al lado de la pantalla: de frente a los que están sentados)
    host: { x: c.x - 2.3, y: c.y + 1.2 },
    seats: [seat(0, "far"), seat(-1.2, "near"), seat(1.2, "far"), seat(0, "near"), seat(-1.2, "far"), seat(1.2, "near")],
  };
}

const sameSpot = (a: Pt, b: Pt) => Math.abs(a.x - b.x) < 0.05 && Math.abs(a.y - b.y) < 0.05;

/** El asiento de la sala de reuniones donde está sentado este agente ahora (ya llegó y no camina), o null. */
export function meetingSeatAt(world: OfficeWorld, a: Actor): MeetingSeat | null {
  // (su asiento: el de quien te espera o está con una visita, o el de quien planifica o se reúne en la mesa)
  const mine = a.room ?? a.meeting;
  if (a.away || a.path.length || !mine) return null;
  return meetingRoomOf(world).seats.find((s) => sameSpot(s, a) && sameSpot(s, mine)) ?? null;
}

/** ¿Hay una reunión en la sala? (alguien fue a sentarse a esperarte por su consulta, o vino otra oficina) */
export function meetingOn(world: OfficeWorld): boolean {
  if (world.visit && world.visit.stage !== "leaving") return true;
  // (alguien te espera en la sala con lo hecho para que lo apruebes)
  if (world.gate && world.actors.some((a) => !a.away && a.state === "door" && a.room)) return true;
  if (world.questions <= 0) return false;
  return world.actors.some((a) => !a.away && a.asking > 0 && a.room);
}

/** ¿Hay una videollamada con otra oficina (sonando o en curso)? */
export function onCall(world: OfficeWorld): boolean {
  const v = world.visit;
  // (una entrante que todavía suena esperando a la persona no es una llamada en curso: Vos va a la sala al atender)
  return Boolean(v && v.stage !== "leaving" && !(v.stage === "ringing" && v.ask));
}

/** ¿Vos está en una llamada entre personas (atendida, hasta que alguien corte)? Mientras tanto no deja la sala. */
function heldCall(world: OfficeWorld): boolean {
  const v = world.visit;
  return Boolean(v && v.held && v.stage === "seated");
}

/**
 * Dónde se sienta Vos en la videollamada: la silla del lado de adelante más cercana a la pantalla (se lo ve de
 * espaldas, girado hacia la pantalla, con su notebook en la mesa).
 */
export function callSeat(world: OfficeWorld): MeetingSeat {
  return meetingRoomOf(world).seats[1];
}

/** Un asiento libre de la sala (ni un agente va a él ni lo tiene Vos en una llamada), del `from` en adelante; null si no queda. */
function freeMeetingSeat(world: OfficeWorld, from = 0): MeetingSeat | null {
  const seats = meetingRoomOf(world).seats;
  const mine = onCall(world) ? callSeat(world) : null;
  for (let i = from; i < seats.length; i++) {
    const s = seats[i];
    // (la silla de Vos en la videollamada queda para él)
    if (mine && sameSpot(s, mine)) continue;
    if (world.actors.some((a) => !a.away && a.room && sameSpot(s, a.room))) continue;
    return s;
  }
  return null;
}

/** Manda a un agente a sentarse en la sala de reuniones (si puede ir y hay lugar). */
function sitInMeeting(world: OfficeWorld, a: Actor): boolean {
  if (a.away || a.room || a.state === "door" || a.state === "sleep") return false;
  const s = freeMeetingSeat(world);
  if (!s) return false;
  a.room = { x: s.x, y: s.y };
  go(a, { kind: "home" });
  return true;
}

/** Los que estaban en la sala por esto vuelven a lo suyo. */
function leaveMeeting(world: OfficeWorld, a: Actor, waitMs = 1500) {
  if (!a.room) return;
  a.room = null;
  go(a, { kind: "wait", ms: waitMs }, { kind: "home" });
}

/**
 * **La videollamada con otra oficina.** Cuando otra oficina le pide algo a esta (o esta le pidió algo a otra y espera la
 * respuesta), nadie cruza de oficina: cada uno se queda en la suya y lo hablan por la **pantalla de la sala de
 * reuniones**, como una reunión con cámara de los dos lados. En la pantalla se ve al Vos de la otra oficina (vestido como
 * lo vistieron allá, con el saco del color de su oficina), con su nombre y la marca «en vivo»; acá, Vos se para junto a
 * la pantalla y se sientan los agentes que tienen que ver. Lo que se dicen se ve en globos (lo de la otra oficina, sobre
 * la pantalla) y entero en la ventanita de chat de la pantalla del juego, desde donde la persona escribe.
 */
export type Visit = {
  /** Qué pedido es (para no volver a empezar la llamada si llega el mismo). */
  key: string;
  /** Con qué oficina es (su cartel) y el color de su traje. */
  from: string;
  hue: number | null;
  /** Cómo vistió la persona de esa oficina a su Vos (viene en el pedido), o null: entonces, uno distinto del tuyo. */
  look?: Record<string, string | null> | null;
  /** `in`: la otra oficina te pide algo · `out`: vos le pediste algo y esperás su respuesta. */
  dir: "in" | "out";
  /** Los agentes que tienen que ver (las claves de los que fueron a la sala). */
  with: string[];
  /** Llamando, en la llamada, ya respondido (se despiden) o cortando. */
  stage: "ringing" | "seated" | "answered" | "leaving";
  /** Desde cuándo está en esta etapa. */
  since: number;
  /** Lo que dice la otra oficina (en un globo sobre la pantalla) y hasta cuándo se ve. */
  say?: { text: string; until: number; tone: Tone } | null;
  /** Lo que pidió y lo que se respondió (para la charla), desde cuándo están en la llamada y por qué parte de la charla va. */
  asks?: string;
  answer?: string;
  seatedAt?: number;
  talk?: number;
  /** El último mensaje de la charla que ya se mostró (para mostrar solo los nuevos). */
  heard?: string;
  /** Espera a que la persona atienda (el aviso de llamada entrante en la pantalla): no se atiende sola. */
  ask?: boolean;
  /** Una llamada tuya que espera a que la otra oficina atienda de verdad (su mensaje `accepted`): no se da por atendida sola. */
  wait?: boolean;
  /**
   * Una llamada **entre personas** (la atendió la persona, o la hizo ella): dura hasta que alguien corta con el botón
   * (`closeCall`). No se corta sola por tiempo, no trae la charla de relleno y Vos no deja la sala mientras tanto.
   */
  held?: boolean;
  /** Quién la cortó con el botón: esta oficina (`me`) o la otra (`them`). */
  endedBy?: "me" | "them";
  /**
   * Cómo terminó sin atenderse: nadie atendió a tiempo (`missed`), la persona la cortó (`declined`) o, en una que
   * hiciste vos, la otra oficina no pudo atender (`busy`: «intentá más tarde»).
   */
  unanswered?: "missed" | "declined" | "busy";
  /** El pedido entero y la charla de la llamada (`mine`: lo dijo esta oficina), para la ventanita de la demo. */
  askFull?: string;
  chat?: { text: string; mine: boolean; busy?: boolean; accepted?: boolean; ended?: boolean }[];
};

/**
 * Un mensaje en la llamada que está en curso (`mine`: lo dice esta oficina): se ve en su globo y queda en la charla.
 * En una sesión de verdad los mensajes llegan con el tablero (`setVisit` con `last`); esto es para la demo.
 */
export function sayInCall(world: OfficeWorld, text: string, mine: boolean) {
  const v = world.visit;
  if (!v || v.stage === "leaving" || !text.trim()) return;
  setVisit(world, { key: v.key, from: v.from, hue: v.hue, dir: v.dir, look: v.look ?? null, last: { text: text.trim(), mine } });
}

/** Cuánto suena antes de que atiendan, y cuánto se despiden al cortar. */
const RING_MS = 2600;
const BYE_MS = 3200;

/**
 * Empieza (o termina) la videollamada de un pedido entre oficinas. `v.dir`: `in` (otra oficina te pide algo; la pone
 * la pantalla con los pedidos sin responder para esta PC) u `out` (le pediste algo a otra y esperás). Con `null`, el
 * pedido se respondió: se dicen la respuesta, se despiden y se corta. `v.last`: el último mensaje de la charla del
 * pedido (`mine`: lo escribió esta oficina), que se ve en un globo cuando llega uno nuevo.
 */
export function setVisit(
  world: OfficeWorld,
  v: { key: string; from: string; hue?: number | null; roles?: string[]; text?: string | null; look?: Record<string, string | null> | null; dir?: "in" | "out"; wait?: boolean; hold?: boolean; last?: { text: string; mine: boolean; busy?: boolean; accepted?: boolean; ended?: boolean } | null } | null,
  answer: string | null = null,
) {
  const now = world.visit ?? null;
  if (!v) {
    if (now && answer) now.answer = short(firstLine(answer) ?? "", 60);
    if (!now || now.stage === "leaving" || now.stage === "answered") return;
    now.stage = "answered";
    now.since = world.t;
    const lead = world.actors.find((a) => now.with.includes(a.key) && !a.away);
    if (now.dir === "in") {
      // Le dimos la respuesta: Vos se la dice por la pantalla y la otra oficina agradece
      world.boss.say = { text: now.answer ? L`Acá va: ${now.answer}` : L`Acá va la respuesta`, until: world.t + 4200, tone: "ok" };
      now.say = { text: L`¡Gracias! Se lo llevo a mi equipo`, until: world.t + 4200, tone: "ok" };
      if (lead) say(world, lead, L`Listo: va la respuesta para ${now.from}`, "ok", 4000);
    } else {
      // Nos respondieron: la otra oficina lo dice por la pantalla y acá se agradece
      now.say = { text: now.answer ? L`Acá va: ${now.answer}` : L`Acá va la respuesta`, until: world.t + 4200, tone: "ok" };
      world.boss.say = { text: L`¡Gracias! Seguimos con esto`, until: world.t + 4200, tone: "ok" };
    }
    world.version++;
    return;
  }
  if (now && now.key === v.key && now.stage !== "leaving") {
    // La misma llamada: si llegó un mensaje nuevo de la charla, se ve en su globo
    const last = v.last ?? null;
    // (la otra oficina cortó: no pudo atender)
    if (last?.busy && !last.mine && now.dir === "out") {
      callBusy(world);
      return;
    }
    // La otra oficina cortó la llamada
    if (last?.ended && !last.mine) {
      closeCall(world, false);
      return;
    }
    // La otra oficina atendió (o ya te escribió): recién ahí empieza la llamada
    if (last && !last.mine && now.dir === "out" && now.stage === "ringing") pickUp(world, now);
    // (el aviso de «atendí» no es algo que se dijo: no va a un globo)
    if (last?.accepted) {
      now.heard = last.text;
      return;
    }
    if (last && last.text !== now.heard) {
      now.heard = last.text;
      now.chat = [...(now.chat ?? []), { text: last.text, mine: last.mine }].slice(-40);
      const text = short(firstLine(last.text) ?? "", 60);
      if (last.mine) world.boss.say = { text, until: world.t + 5200, tone: "info" };
      else now.say = { text, until: world.t + 5200, tone: "info" };
      world.version++;
    }
    return;
  }
  // (ya se habló de este pedido y se cortó sin respuesta: no vuelve a llamar por el mismo)
  if (world.visitsGone?.includes(v.key)) return;
  // (lo último que se sabe del pedido es que la otra oficina no pudo atender: no se la vuelve a llamar sola)
  if (v.last?.busy && !v.last.mine && (v.dir ?? "in") === "out") {
    world.visitsGone = [...(world.visitsGone ?? []), v.key].slice(-50);
    return;
  }
  // Una llamada por vez: la que te piden algo va antes que la que esperás
  if (now && now.stage !== "leaving" && now.dir === "in" && v.dir === "out") return;
  if (now && now.stage !== "leaving") endCall(world, false);
  const dir = v.dir ?? "in";
  const call: Visit = { key: v.key, from: v.from, hue: v.hue ?? null, look: v.look ?? null, dir, ask: dir === "in" && Boolean(world.callsAsk), wait: dir === "out" && Boolean(v.wait) && !(v.last && !v.last.mine), held: Boolean(v.hold), with: [], stage: "ringing", since: world.t, heard: v.last?.text, askFull: v.text ?? "", chat: v.last ? [{ text: v.last.text, mine: v.last.mine }] : [] };
  world.visit = call;
  call.asks = v.text ? short(firstLine(v.text) ?? "", 60) : "";
  // A la sala van los que tienen que ver: los roles que se indican o, si no, los que el pedido nombra en su texto
  // (hasta dos); y siempre quien lidera el equipo
  const said = (v.text ?? "").toLowerCase();
  const named = v.roles?.length ? v.roles : [...new Set(world.actors.filter((x) => x.key === x.role).map((x) => x.role))].filter((r) => r.length > 2 && said.includes(r.toLowerCase())).slice(0, 2);
  const lead = world.actors.find((x) => !x.away && x.key === x.role)?.role;
  for (const role of [...new Set([...(lead ? [lead] : []), ...named])]) {
    const a = world.actors.find((x) => x.role === role && !x.away);
    if (a && sitInMeeting(world, a)) call.with.push(a.key);
  }
  if (!call.with.length) {
    const a = world.actors.find((x) => !x.away && x.key === x.role && sitInMeeting(world, x));
    if (a) call.with.push(a.key);
  }
  world.version++;
}

/** Se atiende la llamada: empieza la reunión por la pantalla de la sala. */
function pickUp(world: OfficeWorld, v: Visit) {
  // (la que esperaba a la otra oficina es entre personas: dura hasta que alguien corte)
  if (v.wait) v.held = true;
  // Vos deja lo que estaba haciendo en la cocina y va a sentarse a la sala
  const b = world.boss;
  if (b.lounge) {
    b.lounge = null;
    b.cup = false;
    if (!b.busy) {
      b.plan = [];
      b.path = [];
      b.wait = 0;
    }
  }
  v.stage = "seated";
  v.since = world.t;
  v.seatedAt = world.t;
  v.talk = 0;
  v.say = { text: L`¡Hola! Te hablo desde ${v.from}`, until: world.t + 4200, tone: "info" };
  world.version++;
}

/** Cuánto suena una llamada entrante esperando a la persona antes de quedar como perdida. */
export const RING_IN_MS = 25_000;
/** Cuánto suena una llamada tuya esperando a que la otra oficina atienda (un poco más: el aviso tarda en llegarle). */
export const RING_OUT_MS = 45_000;

/** La pantalla tiene (o deja de tener) el aviso de llamada entrante: con él, las llamadas esperan a la persona. */
export function askOnCalls(world: OfficeWorld, on: boolean) {
  world.callsAsk = on;
}

/** La persona atiende la llamada entrante que está sonando. `false` si no había ninguna sonando. */
export function acceptCall(world: OfficeWorld): boolean {
  const v = world.visit;
  if (!v || v.stage !== "ringing") return false;
  v.held = true;
  pickUp(world, v);
  return true;
}

/**
 * Alguien **corta la llamada con el botón** (`mine`: fue en esta oficina): se despiden y cada uno vuelve a lo suyo. Es
 * la única forma de terminar una llamada entre personas. `false` si no había ninguna en curso.
 */
export function closeCall(world: OfficeWorld, mine: boolean): boolean {
  const v = world.visit;
  if (!v || v.stage === "leaving") return false;
  v.endedBy = mine ? "me" : "them";
  v.stage = "leaving";
  v.since = world.t;
  if (mine) {
    world.boss.say = { text: L`Corto. ¡Gracias!`, until: world.t + BYE_MS, tone: "info" };
    v.say = { text: L`¡Chau!`, until: world.t + BYE_MS, tone: "info" };
  } else {
    v.say = { text: L`Corto. ¡Gracias!`, until: world.t + BYE_MS, tone: "info" };
    world.boss.say = { text: L`¡Chau!`, until: world.t + BYE_MS, tone: "info" };
  }
  world.visitsGone = [...(world.visitsGone ?? []), v.key].slice(-50);
  for (const a of world.actors) if (v.with.includes(a.key)) leaveMeeting(world, a);
  world.version++;
  return true;
}

/**
 * En una llamada que hiciste vos: la otra oficina **no pudo atender** (su persona cortó). Se ve en la pantalla de la
 * sala («No pueden atender ahora: intentá más tarde»), se corta y no se la vuelve a llamar sola por el mismo pedido.
 * `false` si no había una llamada tuya en curso.
 */
export function callBusy(world: OfficeWorld): boolean {
  const v = world.visit;
  if (!v || v.dir !== "out" || v.stage === "leaving") return false;
  v.unanswered = "busy";
  v.stage = "leaving";
  v.since = world.t;
  v.say = { text: L`No pueden atender ahora: intentá más tarde`, until: world.t + BYE_MS, tone: "warn" };
  world.boss.say = { text: L`Dale, pruebo más tarde`, until: world.t + BYE_MS, tone: "info" };
  world.visitsGone = [...(world.visitsGone ?? []), v.key].slice(-50);
  for (const a of world.actors) if (v.with.includes(a.key)) leaveMeeting(world, a);
  world.version++;
  return true;
}

/** La otra oficina atendió la llamada que hiciste (o ya te escribió): empieza. `false` si no estabas llamando. */
export function peerAnswered(world: OfficeWorld): boolean {
  const v = world.visit;
  if (!v || v.dir !== "out" || v.stage !== "ringing") return false;
  pickUp(world, v);
  return true;
}

/** La llamada se cae sin despedida (quien llamaba cortó mientras sonaba): deja de sonar y cada uno sigue en lo suyo. */
export function dropCall(world: OfficeWorld): boolean {
  const v = world.visit;
  if (!v || v.stage === "leaving") return false;
  v.stage = "leaving";
  v.since = world.t;
  v.say = null;
  world.visitsGone = [...(world.visitsGone ?? []), v.key].slice(-50);
  for (const a of world.actors) if (v.with.includes(a.key)) leaveMeeting(world, a);
  world.version++;
  return true;
}

/**
 * Quien llamó corta antes de que atiendan (o en medio de la llamada): se corta sin despedida y no se vuelve a llamar
 * sola por ese pedido. `false` si no había una llamada tuya en curso.
 */
export function hangUpCall(world: OfficeWorld): boolean {
  const v = world.visit;
  if (!v || v.dir !== "out" || v.stage === "leaving") return false;
  v.stage = "leaving";
  v.since = world.t;
  v.say = null;
  world.visitsGone = [...(world.visitsGone ?? []), v.key].slice(-50);
  for (const a of world.actors) if (v.with.includes(a.key)) leaveMeeting(world, a);
  world.version++;
  return true;
}

/** La persona corta la llamada entrante: se corta, a la otra oficina se le avisa que intente más tarde y el pedido sigue esperando. */
export function declineCall(world: OfficeWorld): boolean {
  const v = world.visit;
  if (!v || v.stage !== "ringing") return false;
  v.unanswered = "declined";
  endCall(world, false);
  return true;
}

/** La llamada: suena, atienden y charlan; si nadie responde en un rato, se corta y el pedido sigue esperando. */
function tickVisit(world: OfficeWorld, step: number) {
  void step;
  const v = world.visit;
  if (!v) return;
  // Una llamada entrante que espera a la persona: suena hasta que atiende o la deja; si no hace nada, queda perdida
  if (v.stage === "ringing" && v.ask) {
    if (world.t - v.since > RING_IN_MS) {
      v.unanswered = "missed";
      endCall(world, false);
    }
    return;
  }
  // Una llamada tuya que espera a la otra oficina: suena hasta que atienden (`setVisit` con su `accepted`); si no
  // atienden en un rato, se corta y el pedido sigue abierto
  if (v.stage === "ringing" && v.wait) {
    if (world.t - v.since > RING_OUT_MS) {
      v.unanswered = "missed";
      endCall(world, false);
    }
    return;
  }
  if (v.stage === "ringing" && world.t - v.since > RING_MS) {
    pickUp(world, v);
    return;
  }
  if (v.stage === "seated" && v.seatedAt !== undefined) {
    const b = world.boss;
    const lead = world.actors.find((a) => v.with.includes(a.key) && !a.away);
    // La charla de siempre (un globo por vez) mientras no haya mensajes de verdad en la ventanita
    const lines: (() => void)[] =
      v.dir === "in"
        ? [
            () => (v.say = { text: v.asks ? `? ${v.asks}` : L`Necesitamos algo de ustedes`, until: world.t + 5200, tone: "warn" }),
            () => (b.say = { text: L`Buena pregunta. Lo vemos con el equipo`, until: world.t + 4600, tone: "info" }),
            () => lead && say(world, lead, L`Lo reviso y te digo`, "info", 4200),
          ]
        : [
            () => (b.say = { text: v.asks ? `? ${v.asks}` : L`Necesitamos algo de ustedes`, until: world.t + 5200, tone: "warn" }),
            () => (v.say = { text: L`Dale, lo vemos con el equipo`, until: world.t + 4600, tone: "info" }),
            () => lead && say(world, lead, L`Lo necesitamos para seguir`, "info", 4200),
          ];
    // Entre personas: sin charla de relleno ni corte por tiempo. Se termina cuando alguien corta (`closeCall`)
    if (v.held) return;
    const due = Math.floor((world.t - v.seatedAt) / 5200);
    if (!v.heard && (v.talk ?? 0) <= due && (v.talk ?? 0) < lines.length) {
      lines[v.talk ?? 0]();
      v.talk = (v.talk ?? 0) + 1;
    }
    // Nadie lo respondió en un rato: la llamada no queda abierta para siempre. Se corta, el pedido sigue esperando su
    // respuesta (que llega sola cuando esté) y la charla sigue en la ventanita
    if (world.t - v.seatedAt > VISIT_WAIT_MS) endCall(world, false);
    return;
  }
  if (v.stage === "answered" && world.t - v.since > 4600) endCall(world, true);
  else if (v.stage === "leaving" && world.t - v.since > BYE_MS) {
    world.visit = null;
    world.version++;
  }
}

/** Cuánto dura la llamada sin respuesta antes de cortarse (el pedido sigue esperando). */
export const VISIT_WAIT_MS = 120_000;

/**
 * Se corta la llamada (y los que estaban en la sala vuelven a lo suyo): ya respondida, o sin respuesta todavía
 * (`answered` falso: no llegó en un rato; el pedido sigue esperando y no se vuelve a llamar por el mismo).
 */
function endCall(world: OfficeWorld, answered = true) {
  const v = world.visit;
  if (!v || v.stage === "leaving") return;
  v.stage = "leaving";
  v.since = world.t;
  if (!answered && v.unanswered === "declined") {
    // La persona cortó: a la otra oficina se le avisa que intente más tarde
    world.boss.say = { text: L`Ahora no puedo atender`, until: world.t + BYE_MS, tone: "warn" };
    v.say = { text: L`Dale, intento más tarde`, until: world.t + BYE_MS, tone: "info" };
    world.visitsGone = [...(world.visitsGone ?? []), v.key].slice(-50);
  } else if (!answered && v.unanswered === "missed" && v.dir === "out") {
    // Llamaste y no atendieron
    v.say = null;
    world.boss.say = { text: L`No atienden: pruebo más tarde`, until: world.t + BYE_MS, tone: "warn" };
    world.visitsGone = [...(world.visitsGone ?? []), v.key].slice(-50);
  } else if (!answered) {
    v.say = v.dir === "in" ? { text: L`Les dejo el pedido: me avisan cuando lo tengan`, until: world.t + BYE_MS, tone: "info" } : { text: L`Lo vemos y te avisamos`, until: world.t + BYE_MS, tone: "info" };
    world.boss.say = v.dir === "in" ? { text: L`Te lo mandamos apenas esté`, until: world.t + BYE_MS, tone: "info" } : { text: L`Quedo atento`, until: world.t + BYE_MS, tone: "info" };
    world.visitsGone = [...(world.visitsGone ?? []), v.key].slice(-50);
  }
  for (const a of world.actors) if (v.with.includes(a.key)) leaveMeeting(world, a);
  world.version++;
}

/** Compatibilidad: el paso `visitOut` de los planes de Vos corta la llamada respondida. */
function visitOut(world: OfficeWorld) {
  endCall(world, true);
}

/** El marco de su puerta: por donde entra y sale Vos (en la pared del fondo). */
export function bossDoorway(world: OfficeWorld): Pt {
  return { x: world.room.door.x, y: 0.35 };
}

/**
 * El rato libre de Vos es **en la cocina**, como el del equipo: entra, se hace un café y después va a otro lugar
 * cualquiera (se sienta en un sillón o a una mesa, juega a la consola, saca algo de la heladera o de las máquinas).
 * Dónde está (o adónde va) ahora: el lugar de la cocina que eligió; sin cocina, su lugar junto a la puerta.
 */
export function bossLounge(world: OfficeWorld): { spot: KitchenSpot; index: number; since: number; seated: boolean } | null {
  const l = world.boss.lounge;
  const k = world.kitchen;
  const spot = l && k && l.spot !== undefined ? k.spots[l.spot] : null;
  return l && spot ? { spot, index: l.spot!, since: l.since ?? world.t, seated: l.seated && !world.boss.path.length } : null;
}

/** Un lugar de la cocina para Vos: el del café primero; después, uno libre cualquiera (que no sea el mismo). */
function pickLounge(world: OfficeWorld, rand: () => number, coffee: boolean): number | undefined {
  const k = world.kitchen;
  if (!k?.spots.length) return undefined;
  const taken = new Set(world.actors.filter((a) => !a.away).map((a) => k.at[a.key]));
  // (el rincón de lectura es del equipo: Vos no tiene tiempo para un libro)
  const free = k.spots.map((_, i) => i).filter((i) => !taken.has(i) && i !== world.boss.lounge?.spot && k.spots[i].kind !== "libros" && k.spots[i].kind !== "lectura");
  const cafe = free.filter((i) => k.spots[i].kind === "cafe");
  const pool = coffee && cafe.length ? cafe : free.filter((i) => k.spots[i].kind !== "cafe");
  return pool.length ? pool[Math.floor(rand() * pool.length) % pool.length] : free[0];
}

/** Dónde descansa Vos (su lugar de la cocina; si no hay, junto a su puerta). Se llaman así desde que descansaba en un sillón. */
export function sofaFront(world: OfficeWorld): Pt {
  const l = bossLounge(world);
  return l ? { x: l.spot.x, y: l.spot.y } : { x: world.room.door.x - 2.2, y: 1 };
}
export const sofaSeat = sofaFront;

/** Lo que tarda la puerta en abrirse antes de que Vos cruce (y en cerrarse después). */
const DOOR_MS = 350;

/** Entrar: abre la puerta, aparece en el marco, la cierra y camina hasta su lugar. Pasa una sola vez: después no sale. */
const ENTER: PlanStep[] = [{ kind: "door", open: true }, { kind: "wait", ms: DOOR_MS }, { kind: "enter" }, { kind: "wait", ms: DOOR_MS }, { kind: "door", open: false }, { kind: "home" }];

/** ¿Vos tiene que quedarse en la oficina aunque no esté haciendo nada? (Te esperan: aprobación, consultas, chat.) */
function bossStays(world: OfficeWorld): boolean {
  return Boolean(world.gate) || world.questions > 0 || world.actors.some((a) => a.chatting) || Boolean(world.visit && world.visit.stage !== "leaving");
}

/** Frente a la ventana (por donde sale la entrega) y del otro lado (afuera). */
export function windowSpots(world: OfficeWorld): { inside: Pt; outside: Pt } {
  const w = world.room.wall.find((x) => x.kind === "window");
  const y = w ? w.from + w.len / 2 : 3;
  return { inside: { x: 1.3, y }, outside: { x: -2.5, y } };
}

/** Dónde "vive" el personaje según su estado: su silla, la puerta (espera tu aprobación) o el festejo. */
function homeOf(world: OfficeWorld, a: Actor): "seat" | "door" | "party" {
  if (a.state === "door") return "door";
  if (a.state === "party") return "party";
  return "seat";
}

/** Dónde festeja cada uno: en filas frente al pizarrón. */
function partySpot(world: OfficeWorld, a: Actor): Pt {
  const i = Math.max(0, world.actors.indexOf(a));
  const { gx, board } = world.room;
  const per = Math.max(1, Math.floor((gx - 6) / 1.2));
  const row = Math.floor(i / per);
  const inLine = Math.min(per, world.actors.length - row * per);
  const x = board.x - ((inLine - 1) * 1.2) / 2 + (i % per) * 1.2;
  return { x: Math.min(gx - 1, Math.max(1.5, x)), y: 1.6 + (row % 3) * 1.1 };
}

function homePoint(world: OfficeWorld, a: Actor): Pt {
  const h = homeOf(world, a);
  // (te espera para que apruebes: sentado en la sala de reuniones; si no había lugar, en tu puerta)
  if (h === "door") return a.room ?? world.room.door;
  if (h === "party") return partySpot(world, a);
  // En la sala de reuniones (te espera por una consulta, o está con la visita de otra oficina)
  if (a.room) return a.room;
  // Trabajando en la mesa (planificación, una reunión) o en el rack (verificación, integración)
  if (a.meeting) return a.meeting;
  const seat = world.desks[a.desk].seat;
  // Se corrió a un costado: tomaste el control de su paso
  return a.aside ? { x: seat.x - 0.9, y: seat.y + 0.4 } : seat;
}

/** La base de carga de cada robot (donde descansa sin trabajo). */
function chargerOf(world: OfficeWorld, a: Actor): Pt {
  // En la oficina clara descansan en la cocina: cada uno en el lugar que eligió
  if (world.kitchen) return kitchenSpotOf(world, a);
  // La de su puesto (con zonas, en el pasillo de su zona)
  const chargers = world.room.chargers;
  return chargers[a.desk] ?? chargers[a.desk % chargers.length];
}

/**
 * Adónde vuelve al terminar un recado (el paso `home`): a su lugar, salvo que no tenga nada que hacer (terminó su parte,
 * no lleva nada, no lo esperan en la mesa ni en el rack): entonces va directo a su base de carga. Si volviera a sentarse
 * se quedaría un rato en el puesto sin hacer nada, como si trabajara, antes de irse a cargar.
 */
function backTo(world: OfficeWorld, a: Actor): Pt {
  // (Si espera una respuesta, la espera en su puesto)
  const free = a.state === "idle" && !a.meeting && !a.carrying && !a.chatting && !a.asking && a.key === a.role && !inPendingLink(world, a);
  const running = world.status === "running" || world.status === "waiting_approval";
  // (Solo si lo que le queda del recado no camina: decir algo o soltar lo que llevaba)
  if (free && running && a.plan.every((p) => p.kind === "say" || p.kind === "drop")) {
    a.idleSince = Number.POSITIVE_INFINITY;
    return chargerOf(world, a) ?? homePoint(world, a);
  }
  return homePoint(world, a);
}

function go(a: Actor, ...steps: PlanStep[]) {
  a.plan = steps;
  a.path = [];
  a.wait = 0;
  // Lo que le toca hacer ya lo lleva a algún lado (y termina en su lugar)
  a.arrive = false;
}

// ── Vos ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Vos hace algo: entra por tu puerta (si no estaba), hace los pasos y se va (`stay`: se queda, como cuando tomás el
 * control de un paso). Si ya estaba haciendo otra cosa, lo hace después.
 */
function bossDo(world: OfficeWorld, steps: PlanStep[], stay = false) {
  const b = world.boss;
  // En una llamada entre personas Vos no deja la sala: lo que tenía que hacer queda para cuando corten
  if (heldCall(world)) {
    b.later = [...(b.later ?? []), { steps, stay }].slice(-12);
    return;
  }
  // Estaba tomando café en el sillón: se levanta y va desde ahí (si le queda tiempo de café, después vuelve)
  if (b.lounge?.seated) b.lounge.seated = false;
  if (!b.busy) {
    // Si estaba saliendo, se da vuelta donde esté; si está afuera, entra por su puerta
    b.path = [];
    b.wait = 0;
    b.plan = b.inside ? [] : [...ENTER];
    b.busy = true;
  } else b.plan = b.plan.filter((p) => p.kind !== "hide");
  // Al terminar, `tickBoss` decide: se queda en su lugar si lo necesitan o sale por la puerta
  b.plan.push(...steps, ...(stay ? [] : [{ kind: "hide" } as PlanStep]));
}

/** Al lado de un robot (donde esté: su puesto, la mesa o el rack), para que Vos le dé algo. */
function besides(world: OfficeWorld, a: Actor): Pt {
  const p = homePoint(world, a);
  return { x: Math.min(world.room.gx - 0.6, p.x + 0.9), y: p.y };
}

/** ¿Este rol planifica? (Trabaja una vez, sin tarea, antes de que haya tareas.) */
function isPlanner(world: OfficeWorld, role: string, task: string | null): boolean {
  if (task) return false;
  const { plan, close, publish } = world.stages;
  if (close.includes(role) || publish.includes(role)) return false;
  return plan.length ? plan.includes(role) : Object.keys(world.tasks).length === 0;
}

function openGate(world: OfficeWorld, key: string | null, message: string, instant: boolean) {
  const role = key ? key.replace(/^tasks:/, "") : null;
  const who = (role && world.actors.find((a) => a.role === role && !a.away)) || world.actors.find((a) => world.stages.publish.includes(a.role)) || world.actors[0] || null;
  world.gate = { message, role: who?.role ?? null };
  if (who) {
    // F16: te espera en la sala de reuniones, sentado con lo hecho, y Vos entra y se para junto a la pantalla
    // (`bossHome`) hasta que apruebes o pidas cambios. Si no queda lugar en la sala, en tu puerta, como antes
    if (!who.room) {
      const seat = freeMeetingSeat(world);
      if (seat) who.room = { x: seat.x, y: seat.y };
    }
    who.state = "door";
    who.meeting = null;
    if (instant) Object.assign(who, homePoint(world, who));
    else {
      // (lleva el paquete de lo hecho)
      who.carrying = L`lo hecho`;
      who.carryKind = "package";
      go(who, { kind: "home" });
    }
  }
}

function closeGate(world: OfficeWorld, decision: string | null, instant: boolean) {
  world.gate = null;
  const approved = decision === "approved";
  if (!instant && decision) bossDo(world, [{ kind: "anim", row: approved ? 5 : 6, ms: 1800 }]);
  for (const a of world.actors) {
    if (a.state !== "door") continue;
    a.state = "idle";
    a.idleSince = world.t;
    // Se levanta de la sala (salvo que siga ahí por una consulta suya o por la visita de otra oficina)
    if (a.room && a.asking <= 0 && !(world.visit?.with.includes(a.key) && world.visit.stage !== "leaving")) a.room = null;
    if (instant) {
      a.carrying = null;
      Object.assign(a, homePoint(world, a));
      continue;
    }
    // Aprobado: festeja un segundo y sigue; con cambios, vuelve a su puesto con tus comentarios (cubo naranja)
    if (approved) {
      a.carrying = null;
      say(world, a, L`¡Aprobado!`, "ok");
      go(a, { kind: "wait", ms: 900 }, { kind: "home" });
    } else {
      say(world, a, L`Pediste cambios: voy con eso`, "warn");
      a.carrying = L`tus cambios`;
      a.carryKind = "back";
      go(a, { kind: "wait", ms: 1200 }, { kind: "home" }, { kind: "drop" });
    }
  }
}

const STATUS_LABEL: Record<(typeof COLUMNS)[number], string> = { pending: "Por hacer", running: "En curso", done: "Hecha", blocked: "Trabada" };

const toolChange = (tool: string | null, next: string | null) => (next ? L`Cambio de turno: ${tool ?? "?"} → ${next}` : L`Sin ${tool ?? "herramienta"}`);

/** El globito de cada cambio de herramienta (F11). */
const TOOL_TEXT: Record<string, (tool: string, next: string | null) => string> = {
  tool_limit: (t, n) => (n ? L`Sin cupo en ${t}: sigo con ${n}` : L`Sin cupo en ${t}`),
  tool_failed: (t, n) => (n && n !== t ? L`${t} falló: sigo con ${n}` : L`${t} falló: reintento`),
  tool_no_session: (t, n) => (n ? L`${t} sin sesión: sigo con ${n}` : L`${t} sin sesión iniciada`),
  tool_idle: (t, n) => (n ? L`${t} se colgó: sigo con ${n}` : L`${t} se colgó`),
  tool_slow: (t, n) => (n ? L`${t} tarda mucho: sigo con ${n}` : L`${t} tarda mucho`),
  console_storm: (t, n) => (n ? L`${t} abría consolas: sigo con ${n}` : L`${t} abría consolas`),
};
const TOOL_FX: Record<string, ToolFx> = {
  tool_limit: "limite",
  tool_failed: "falla",
  tool_no_session: "sesion",
  tool_idle: "colgada",
  tool_slow: "colgada",
  console_storm: "consolas",
  local_escalated: "local",
  tool_rescue: "rescate",
  escalated: "escalar",
  role_changed: "vos",
};

/** Suma una consulta o una devolución pendiente (y, si no es al ponerse al día, la onda en el puesto que la recibe). */
function addLink(world: OfficeWorld, link: Omit<PendingLink, "start" | "done">, instant: boolean) {
  const links = (world.links ??= []);
  // La misma, otra vez (una pregunta repetida, otra vuelta de la misma devolución): se renueva
  const same = links.findIndex((l) => !l.done && l.kind === link.kind && l.from === link.from && l.to === link.to && l.task === link.task);
  if (same >= 0) links.splice(same, 1);
  const fromKey = link.fromKey ?? actorOf(world, link.from, link.task)?.key ?? null;
  const toKey = link.toKey ?? actorOf(world, link.to, link.task)?.key ?? null;
  links.push({ ...link, fromKey, toKey, start: world.t, done: null });
  // Un tope, por si algo nunca se resuelve (el mundo se guarda en el navegador)
  if (links.length > 40) links.splice(0, links.length - 40);
  // Las dos puntas tienen que estar en su puesto mientras siga pendiente: una copia que ya se había desvanecido
  // vuelve (pasó: el hilo llegaba a un puesto vacío, y parecía que nadie contestaba)
  for (const key of [fromKey, toKey]) {
    const x = key ? world.actors.find((y) => y.key === key) : null;
    if (!x) continue;
    x.fade = null;
    if (x.away) comeBack(world, x);
  }
  if (instant) return;
  const b = world.actors.find((x) => x.key === toKey);
  if (b) (world.ripples ??= {})[b.desk] = { color: link.kind, start: world.t };
}

/** Da por resueltas las pendientes que cumplen `match`: el hilo se pone verde un momento (al ponerse al día, se van). */
function resolveLinks(world: OfficeWorld, match: (l: PendingLink) => boolean, instant: boolean) {
  if (!world.links?.length) return;
  const freed = new Set<Actor>();
  for (const l of world.links) {
    if (l.done || !match(l)) continue;
    for (const end of ["from", "to"] as const) {
      const x = end === "from" && l.from === null ? null : linkActor(world, l, end);
      if (x) freed.add(x);
    }
    l.done = instant ? world.t - LINK_DONE_MS : world.t;
  }
  // Las copias que se habían quedado solo por eso ya no tienen nada que hacer: se desvanecen, como siempre
  for (const a of freed) {
    const rest = restAfter(a);
    if (!rest.length || a.away || inPendingLink(world, a)) continue;
    if (instant) a.away = true;
    else if (!a.path.length && !a.plan.length) go(a, ...rest);
  }
}

/** Las consultas y devoluciones que se dibujan: las pendientes y las recién resueltas (todavía en verde). */
export function pendingLinks(world: OfficeWorld): PendingLink[] {
  return (world.links ?? []).filter((l) => l.done === null || world.t - l.done < LINK_DONE_MS);
}

/**
 * Aplica un evento a la oficina. `instant`: sin animaciones (al abrir una sesión que ya tiene historia: se aplica
 * todo de una y la oficina queda como está ahora). Cada caso dice a qué flujo de `docs/es/arquitectura/oficina/FLUJOS.md` corresponde.
 */
export function applyEvent(world: OfficeWorld, ev: OfficeEvent, { instant = false } = {}) {
  instantNow = instant;
  const role = str(ev.role);
  const task = str(ev.task);
  const step = num(ev.step);
  world.version++;
  switch (ev.type) {
    case "run_started": {
      // F1: Vos entra saludando y deja la orden en la mesa (con la especificación y lo de la sesión anterior)
      const cubes: CarryKind[] = ["order"];
      if (ev.spec) cubes.push("spec");
      if (ev.continuesFrom) cubes.push("prev");
      world.table.title = short(str(ev.order)?.split("\n")[0] ?? world.title, 60);
      if (instant) world.table.cubes = cubes;
      else {
        world.entrance = world.t;
        bossDo(world, [
          { kind: "anim", row: 8, ms: 1400 },
          { kind: "pick", task: "", carry: "order" },
          // (las deja en el archivador: abre un cajón y las guarda)
          { kind: "go", to: cabinetOf(world).spot },
          { kind: "file", ms: FILE_MS },
          ...cubes.map((c) => ({ kind: "table", cube: c }) as PlanStep),
          { kind: "wait", ms: 600 },
        ]);
      }
      log(world, ev, L`Arrancó la sesión: ${short(str(ev.order) ?? "", 80)}`, "info");
      break;
    }
    case "pr_review_loaded": {
      // F1: las revisiones pendientes de los PRs también van a la mesa
      if (!world.table.cubes.includes("prs")) world.table.cubes.push("prs");
      log(world, ev, L`Se cargaron las revisiones pendientes de los pull requests`, "info");
      break;
    }
    case "step_started": {
      if (!role) break;
      const a = actorFor(world, role, step, task, true);
      // La devolución pendiente de esa tarea es de **quien la corrige de verdad**: si la tomó otra copia del rol (la que
      // la tenía estaba con otra tarea, o se abrió una sesión con historia), el hilo y el «↺» pasan a su puesto. Si no,
      // el hilo llegaba a un puesto y el robot que corregía estaba sentado en otro
      if (task) for (const l of world.links ?? []) if (l.kind === "return" && l.done === null && l.to === role && l.task === task) l.toKey = a.key;
      const prevTool = a.tool;
      a.state = "work";
      // Trabaja por la sesión (no por un chat): al terminar el chat no hay que dejarlo libre
      a.chatWork = false;
      a.step = step;
      a.task = task;
      a.tool = str(ev.tool) ?? a.tool;
      a.model = str(ev.model) ?? a.model;
      // Volvió a trabajar: su herramienta tiene cupo de nuevo (la reserva del panel de consumo se llena)
      if (a.tool && world.limits?.[a.tool]) delete world.limits[a.tool];
      a.last = str(ev.label) ?? (task ? L`Trabaja en ${task}` : L`Trabaja`);
      termLine(a, "start", `${task ?? str(ev.label) ?? L`Paso`} · ${a.tool ?? L`su herramienta`}${ev.fallback ? L` (respaldo)` : ""}`, str(ev.at));
      a.sleepUntil = null;
      // Lo que preparaba opensoma ya está: arranca el agente (los conflictos de una rama siguen hasta que termine)
      if (a.phase === "preparando") a.phase = null;
      // Cambió la herramienta sin un aviso antes (el respaldo de siempre): la plaquita gira igual
      if (!instant && prevTool && a.tool !== prevTool && (!a.toolFx || world.t - a.toolFx.t > 8000)) a.toolFx = { kind: "falla", t: world.t };
      // La herramienta de respaldo llega por el teletransportador (si un aviso de antes no lo mandó ya)
      if (!instant && ev.fallback && prevTool && a.tool && a.tool !== prevTool) beamSwap(world, a, a.tool);
      // F2: cada uno trabaja en su computadora, también quien planifica (la mesa es solo de Vos)
      const planner = isPlanner(world, role, task);
      a.meeting = null;
      if (planner) world.lastPlanner = a.key;
      if (task) {
        const info = taskInfoOf(world, task);
        // Si no se sabía de quién es la tarea, es del primero que trabaja en ella
        info.role ??= role;
        if (!info.workers.includes(role)) info.workers.push(role);
        // Pasa a otro rol (dev → tester → revisor): el que tenía el cubo se lo lleva (F7). Las devoluciones ya lo
        // movieron con su `handoff`, así que acá el que lo tiene ya es este
        const holder = info.holder ? world.actors.find((x) => x.key === info.holder) : null;
        if (!instant && holder && holder !== a) passCube(world, holder, a, task, "task", L`Te paso ${task}`);
        info.holder = a.key;
      }
      // F15: quien cierra recorre los puestos que trabajaron juntando sus cubos
      const closing = world.stages.close.includes(role) && !task;
      if (instant) Object.assign(a, homePoint(world, a));
      else if (closing && canWalk(a)) {
        const visits = world.actors.filter((x) => x !== a && !x.away && Object.values(world.taskInfo).some((i) => i.workers.includes(x.role)));
        world.boardNote = { text: L`Cierre`, until: world.t + 15000 };
        say(world, a, L`Junto lo de la sesión`, "info");
        go(
          a,
          ...visits.flatMap((x) => [{ kind: "go", to: besides(world, x) } as PlanStep, { kind: "collect", key: x.key } as PlanStep]),
          { kind: "home" },
          { kind: "drop" },
        );
      } else if (!a.plan.length && !a.path.length) {
        // (Si ya va caminando, por ejemplo a buscar su tarjeta al pizarrón, termina eso: su plan ya vuelve al puesto)
        go(a, { kind: "home" });
        say(world, a, ev.fallback ? L`Lo tomo yo (respaldo)` : planner ? L`A la mesa: planifico` : task ? L`Me pongo con ${task}` : L`Manos a la obra`, ev.fallback ? "warn" : "info");
      } else if (ev.fallback) say(world, a, L`Lo tomo yo (respaldo)`, "warn");
      log(world, ev, L`${role} empezó ${task ?? str(ev.label) ?? L`un paso`} con ${a.tool ?? L`su herramienta`}${ev.fallback ? L` (respaldo)` : ""}`, ev.fallback ? "warn" : "info", role);
      break;
    }
    case "activity": {
      if (!role) break;
      const a = actorFor(world, role, step, task);
      const text = str(ev.text);
      // La terminal guarda también lo que pasó antes de abrir la Oficina (así al tocarlo ya tiene su historia)
      if (text) termLine(a, ev.kind === "text" ? "text" : "tool", text, str(ev.at));
      // El mapa del código de la mesa: qué archivo tocó (lo de antes de abrir queda, sin iluminar)
      if (text && ev.kind !== "text") touchFile(world, a, text, instant);
      // Usó un poder o un objeto: cuenta para sus logros (también lo de antes de abrir la Oficina) y su carta aparece
      // un momento sobre el robot (la misma, no dos veces seguidas)
      const card = text && ev.kind !== "text" ? cardOfActivity(text, world.cards?.[a.role]) : null;
      if (card && !deedsOf(world, a.role).cards.includes(card.id)) deedsOf(world, a.role).cards.push(card.id);
      if (instant) break;
      if (card && !(a.cardFx && a.cardFx.id === card.id && world.t - a.cardFx.t < CARD_FX_MS * 2)) a.cardFx = { ...card, t: world.t };
      if (text) {
        a.last = short(text, 120);
        // F6: un globito cada tanto y solo si dice algo nuevo (lo demás se ve en las pantallas del puesto)
        if (a.state === "work" && text !== a.lastTalk.text && world.t - a.lastTalk.t >= TALK_MS) {
          say(world, a, text, "info", 3000);
          a.lastTalk = { t: world.t, text };
        }
      }
      break;
    }
    case "step_finished": {
      if (!role) break;
      const a = actorFor(world, role, step, task);
      const ok = ev.ok !== false;
      a.state = ok || ev.cut ? "idle" : "blocked";
      a.idleSince = world.t;
      a.step = null;
      a.phase = null;
      a.last = ok ? L`Terminó ${task ?? L`su paso`}` : L`No pudo: ${short(str(ev.error) ?? str(ev.summary) ?? "error", 100)}`;
      termLine(a, ok ? "ok" : "fail", ok ? L`Terminó ${task ?? L`su paso`}` : ev.cut ? L`Paso cortado` : a.last, str(ev.at));
      if (!ok && !ev.cut) world.trouble = a.key;
      // Terminó la planificación (o lo que hacía en la mesa): vuelve a su puesto
      const wasMeeting = Boolean(a.meeting) && !task;
      if (wasMeeting) a.meeting = null;
      if (!instant && !ev.cut) say(world, a, ok ? L`¡Listo!` : L`No pude…`, ok ? "ok" : "bad");
      if (instant) Object.assign(a, homePoint(world, a));
      else if (wasMeeting && canWalk(a)) go(a, { kind: "home" });
      // Una copia en paralelo que terminó se desvanece (si alguien necesita su cubo, primero lo lleva)
      const rest = restAfter(a);
      if (!instant && !ev.cut && rest.length && canWalk(a, task)) go(a, ...rest);
      if (instant && rest.length && !inPendingLink(world, a)) a.away = true;
      if (!ev.cut) log(world, ev, ok ? L`${role} terminó ${task ?? L`su paso`}` : L`${role} no pudo con ${task ?? L`su paso`}`, ok ? "ok" : "bad", role);
      // La devolución quedó corregida
      if (ok && !ev.cut) resolveLinks(world, (l) => l.kind === "return" && l.to === role && (l.task === task || !l.task), instant);
      break;
    }
    case "handoff": {
      // F8: una devolución. El motor solo manda `handoff` cuando alguien le devuelve el trabajo a otro para corregir
      // (un revisor, la verificación, la integración, la verificación final o quien entrega). Los pases normales de un
      // rol al siguiente se ven en `step_started`.
      const from = str(ev.from);
      const to = str(ev.to);
      if (!to || to === "persona") break;
      const info = task ? taskInfoOf(world, task) : null;
      if (info) info.returns++;
      if (isRole(world, from)) deedsOf(world, from).returned++;
      // (le toca corregir a quien la tenía: si esa copia ya se había desvanecido, vuelve; si no, el trabajo «saltaba»
      // al primer robot del rol y el puesto de quien la hizo quedaba vacío)
      const kept = task ? sameWorker(world, world.actors.filter((x) => x.role === to), task) : null;
      if (kept?.away) comeBack(world, kept);
      const b = actorFor(world, to, null, task);
      const reason = firstLine(str(ev.text));
      // (quien devuelve: el del rol que venía con esa tarea, no el primero de su rol)
      // (y si la copia que la trabajó ya se desvaneció, sigue siendo ella: el hilo sale de su puesto, no del de otro)
      const had = (x: Actor) => x.role === from && x.task === task;
      const giverOf = (task && from ? (world.actors.find((x) => had(x) && x.key === info?.holder) ?? world.actors.find(had)) : null) ?? actorOf(world, from, task);
      // ¿Quién devuelve? Un rol del equipo camina con el cubo; la verificación o la integración (que no son robots) lo
      // mandan con el dron desde el rack; la entrega devuelta vuelve por la ventana
      const giver = giverOf && !giverOf.away ? giverOf : null;
      if (!instant) {
        const round = info ? info.returns + 1 : (num(ev.attempt) ?? 1) + 1;
        world.deskNote[b.desk] = { text: L`Vuelta ${round}`, until: world.t + 9000, tone: "warn" };
        // Si la tenía en el rack (verificando o integrando), primero vuelve
        if (giver) giver.meeting = giver.meeting && giver.state !== "work" ? null : giver.meeting;
        if (!task && giver && world.stages.publish.includes(giver.role)) {
          // F17: la entrega volvió con cambios: el paquete entra por la ventana y vuela hasta quien corrige
          world.flight = { out: false, start: world.t };
          flyTo(world, windowSpots(world).outside, b, "back", reason ? `${from}: ${reason}` : L`La entrega volvió con cambios`);
        } else if (giver && giver !== b) passCube(world, giver, b, task, "back", reason ?? L`Te devuelvo ${task ?? L`el trabajo`}`);
        else if (!giver) droneTo(world, b, "back", reason ? `${from ?? L`La verificación`}: ${reason}` : L`Devolución de ${from ?? L`la verificación`}`);
      }
      if (info) info.holder = b.key;
      // Queda pendiente hasta que quien corrige termine su paso con esa tarea (o la tarea se cierre)
      addLink(world, { kind: "return", from: giverOf ? from : null, to, task, round: info ? info.returns + 1 : (num(ev.attempt) ?? 1) + 1, fromKey: giverOf?.key ?? null, toKey: b.key }, instant);
      log(world, ev, L`${from ?? L`Alguien`} le devuelve ${task ?? L`el trabajo`} a ${to}${reason ? `: ${reason}` : ""}`, "warn", giver ? from : to);
      break;
    }
    case "question": {
      // F9: una pregunta entre roles es una mini reunión en la mesa holográfica. Si pregunta opensoma (un arbitraje),
      // van el líder y los que no se ponen de acuerdo, con la pregunta sobre la mesa
      const from = str(ev.from);
      const to = str(ev.to);
      if (!from || !to) break;
      if (isRole(world, from)) deedsOf(world, from).asked++;
      const text = firstLine(str(ev.text));
      log(world, ev, from === "opensoma" ? L`Arbitraje: ${to} decide${text ? ` — ${text}` : ""}` : L`${from} le pregunta a ${to}${text ? `: ${text}` : ""}`, "info", from === "opensoma" ? to : from);
      // Queda pendiente hasta que llegue la respuesta (un arbitraje no: decide en su puesto)
      if (from !== "opensoma" && to !== "persona" && from !== to) addLink(world, { kind: "question", from, to, task, round: 0 }, instant);
      if (instant) break;
      const people: Actor[] = [];
      const found = actorOf(world, to, task);
      const b = found && !found.away ? found : undefined;
      if (b) people.push(b);
      if (from === "opensoma") {
        // Los de la tarea (o, en la entrega, los que vienen devolviéndose el trabajo)
        for (const r of task ? (world.taskInfo[task]?.workers ?? []) : []) {
          const x = world.actors.find((y) => y.role === r && !y.away);
          if (x && !people.includes(x)) people.push(x);
        }
      } else {
        const asking = actorOf(world, from, task);
        const a = asking && !asking.away ? asking : undefined;
        if (a && !people.includes(a)) people.unshift(a);
        if (a) say(world, a, `? ${text ?? L`Pregunta para ${to}`}`, "info", 6000);
      }
      // F9: quien pregunta **se queda en su puesto** hasta que le contesten (se ven por la videollamada de las
      // pantallas, y mientras tanto no se va a cargar: ver `inPendingLink`); la pregunta viaja por el tubo del techo y
      // el otro la lee en el suyo. Si estaba lejos de su puesto, vuelve a esperar ahí. En un arbitraje, decide el
      // líder en su puesto
      const asker = from === "opensoma" ? null : people[0];
      if (b && asker && asker !== b) {
        if (asker.desk !== b.desk) sendTube(world, asker, b, "question", "Dejame ver…");
        else say(world, b, L`Dejame ver…`, "info", 4000);
        const h = homePoint(world, asker);
        if (canWalk(asker, task) && Math.hypot(asker.x - h.x, asker.y - h.y) > 0.05) go(asker, { kind: "home" });
      } else if (b && from === "opensoma") say(world, b, L`Decido: ${short(str(ev.text) ?? L`qué hace falta`, 50)}`, "info", 6000);
      break;
    }
    case "answer": {
      const from = str(ev.from);
      const to = str(ev.to);
      if (!from) break;
      if (isRole(world, from) && to !== "persona") deedsOf(world, from).answered++;
      const text = firstLine(str(ev.text));
      log(world, ev, L`${from} responde${to ? L` a ${to}` : ""}${text ? `: ${text}` : ""}`, "info", from);
      // (con copias en paralelo: la de esa tarea, no todas las consultas de ese rol)
      resolveLinks(world, (l) => l.kind === "question" && l.to === from && (!to || l.from === to) && (!task || !l.task || l.task === task), instant);
      if (instant) {
        for (const a of world.actors) if (a.meeting && !isPlannerNow(world, a)) a.meeting = null;
        break;
      }
      const answering = actorOf(world, from, task);
      const a = answering && !answering.away ? answering : undefined;
      if (a) say(world, a, text ?? L`Respondo`, "ok", 6000);
      // Termina la reunión: cada uno vuelve a lo suyo (los que planifican siguen en la mesa)
      world.table.titleUntil = Math.min(world.table.titleUntil, world.t + 4000);
      for (const p of world.actors) {
        if (!p.meeting || isPlannerNow(world, p) || isAtRack(world, p)) continue;
        p.meeting = null;
        if (!p.path.length && !p.plan.length) go(p, { kind: "wait", ms: 1500 }, { kind: "home" });
      }
      break;
    }
    case "question_to_return":
      // Una pregunta que vuelve a quien preguntó (la respuesta llega con `answer`): solo el Diario
      log(world, ev, L`${str(ev.from) ?? L`Alguien`} sigue con la respuesta de ${str(ev.to) ?? L`otro rol`}`, "info", str(ev.from));
      break;
    case "office_request":
    case "office_waiting":
    case "office_answer": {
      // F22 · Pedidos entre oficinas (`board/requests.mjs` del motor): el robot necesita algo que hace otra oficina.
      // Vos va a su puesto, se lleva el pedido y sale a buscarlo; si todavía no está, el puesto lo dice mientras espera;
      // cuando llega, el puesto dice de qué oficina vino (la entrega en mano es la de `person_answer`, que viene atrás)
      const who = str(ev.role);
      const a = who ? actorOf(world, who, task) : null;
      const other = (ev.type === "office_request" ? str(ev.to) : str(ev.from)) ?? L`otra oficina`;
      const front = str(ev.front);
      if (ev.type === "office_request") {
        if (a && !a.away && !instant) {
          world.deskNote[a.desk] = { text: L`Pedido a ${other}`, until: world.t + 12000, tone: "info" };
          bossDo(world, [{ kind: "go", to: besides(world, a) }, { kind: "pick", task: "", carry: "note" }, { kind: "sayTo", key: a.key, text: L`Se lo pido a ${other}`, tone: "info" }, { kind: "wait", ms: 700 }]);
        }
        log(world, ev, L`Le pediste a ${other} lo que necesita ${who ?? L`el equipo`}: ${short(str(ev.text) ?? "", 90)}`, "info", who);
      } else if (ev.type === "office_waiting") {
        if (a && !a.away && !instant) world.deskNote[a.desk] = { text: front ? L`Espera a ${front} (${other})` : L`Espera a ${other}`, until: world.t + 20000, tone: "warn" };
        log(world, ev, L`${other} todavía no lo tiene${front ? L`: lo entrega ${front}` : ""}. ${who ?? L`El equipo`} sigue esperando`, "warn", who);
      } else {
        if (a && !a.away && !instant) world.deskNote[a.desk] = { text: L`Llegó de ${other}`, until: world.t + 12000, tone: "ok" };
        log(world, ev, L`${other} entregó lo que necesitaba ${who ?? L`el equipo`}${front ? L` (al terminar ${front})` : ""}: ${short(str(ev.text) ?? "", 90)}`, "ok", who);
      }
      break;
    }
    case "office_visit_msg": {
      // Un mensaje de la charla de la videollamada (para la demo y las repeticiones)
      const v = world.visit;
      // (en una llamada que atendió la persona, lo de esta oficina lo escribe ella: el guion no habla por ella)
      if (!instant && v && v.key === (str(ev.id) ?? "visita") && !(v.held && ev.mine === true)) sayInCall(world, str(ev.text) ?? "", ev.mine === true);
      break;
    }
    case "office_visit_busy": {
      // La oficina a la que llamaste no pudo atender (para la demo y las repeticiones)
      if (!instant && world.visit?.key === (str(ev.id) ?? "visita")) callBusy(world);
      log(world, ev, L`${str(ev.from) ?? L`Otra oficina`} no pudo atender: intentá más tarde`, "warn");
      break;
    }
    case "office_visit":
    case "office_visit_done": {
      // Otra oficina vino a pedir algo (y cuando se le respondió): su Vos entra por tu puerta y se arma la reunión en
      // la sala (`setVisit`). En una sesión de verdad lo pone la pantalla con los pedidos del tablero; estos eventos
      // son para la demo y las repeticiones
      const from = str(ev.from) ?? L`otra oficina`;
      // Una llamada que atendió la persona solo se termina con el botón Cortar: el guion de la demo no la cierra
      if (ev.type === "office_visit_done" && world.visit?.held && world.visit.key === (str(ev.id) ?? "visita")) break;
      if (ev.type === "office_visit") {
        log(world, ev, ev.dir === "out" ? L`Le pediste a ${from}: ${short(str(ev.text) ?? "", 90)}` : L`${from} vino a pedir: ${short(str(ev.text) ?? "", 90)}`, "warn");
        if (!instant) setVisit(world, { key: str(ev.id) ?? "visita", from, hue: typeof ev.hue === "number" ? ev.hue : 0, roles: Array.isArray(ev.roles) ? ev.roles.map(String) : undefined, text: str(ev.text), dir: ev.dir === "out" ? "out" : "in" });
      } else {
        log(world, ev, world.visit?.dir === "out" ? L`${from} te respondió: ${short(str(ev.text) ?? "", 90)}` : L`Se le respondió a ${from}: ${short(str(ev.text) ?? "", 90)}`, "ok");
        // (solo la llamada de ese pedido: la respuesta de otro no corta la que está en curso)
        if (!instant && world.visit?.key === (str(ev.id) ?? "visita")) setVisit(world, null, str(ev.text));
      }
      break;
    }
    case "person_question": {
      // F10: el robot va a tu puerta con la mano levantada, deja la consulta y vuelve a esperar
      const from = str(ev.from);
      if (!from) break;
      const a = actorFor(world, from, null, task);
      a.asking++;
      world.questions++;
      if (!instant) {
        say(world, a, L`Tengo una consulta para vos`, "warn", 6000);
        // Va a la sala de reuniones a esperarte sentado (Vos entra y se para junto a la pantalla: `bossHome`); si no
        // puede ir o no hay lugar, deja la consulta en tu puerta y vuelve a su puesto, como antes
        // (aunque venga caminando de otra cosa: deja eso y va a la sala)
        if (!sitInMeeting(world, a) && canWalk(a, a.task)) go(a, { kind: "go", to: { x: world.room.door.x - 1, y: world.room.door.y + 0.6 } }, { kind: "wait", ms: 900 }, { kind: "home" });
      }
      log(world, ev, L`${from} te hizo una consulta: ${short(str(ev.text) ?? "", 90)}`, "warn", from);
      break;
    }
    case "person_answer": {
      // F10: Vos le lleva la respuesta (cubo blanco), escribiendo en la tablet; el robot baja la mano
      const to = str(ev.to);
      const a = to ? world.actors.find((x) => x.role === to && x.asking > 0) ?? world.actors.find((x) => x.role === to) : null;
      if (a && a.asking > 0) a.asking--;
      world.questions = Math.max(0, world.questions - 1);
      // Te esperaba en la sala de reuniones: Vos va junto a la pantalla, lo conversan un momento, le da la respuesta
      // y recién ahí el agente se levanta y vuelve a lo suyo (aunque la respuesta llegue enseguida, la reunión se ve)
      const inRoom = Boolean(a?.room);
      const stays = Boolean(a && (a.asking > 0 || (world.visit?.with.includes(a.key) && world.visit.stage !== "leaving")));
      if (a && inRoom && instant && !stays) a.room = null;
      if (a && !instant)
        bossDo(world, [
          ...(inRoom ? [{ kind: "go", to: meetingRoomOf(world).host } as PlanStep, { kind: "wait", ms: 3200 } as PlanStep] : []),
          { kind: "pick", task: "", carry: "answer" },
          { kind: "go", to: besides(world, a) },
          { kind: "anim", row: 4, ms: 1200 },
          { kind: "drop" },
          { kind: "sayTo", key: a.key, text: L`¡Gracias!`, tone: "ok" },
          ...(inRoom && !stays ? [{ kind: "release", key: a.key } as PlanStep] : []),
        ]);
      log(world, ev, L`Respondiste la consulta${to ? L` de ${to}` : ""}${str(ev.text) ? `: ${short(str(ev.text)!, 80)}` : ""}`, "ok", to);
      break;
    }
    case "gate":
      openGate(world, str(ev.key), str(ev.message) ?? L`Espera tu aprobación`, instant);
      log(world, ev, L`Espera tu aprobación: ${short(str(ev.message) ?? "", 90)}`, "warn", world.gate?.role ?? null);
      break;
    case "gate_resolved":
      closeGate(world, str(ev.decision), instant);
      log(world, ev, ev.decision === "approved" ? L`Aprobaste` : L`Pediste cambios${str(ev.feedback) ? `: ${short(str(ev.feedback)!, 80)}` : ""}`, ev.decision === "approved" ? "ok" : "warn");
      break;
    case "verify_started": {
      world.rack = { state: "busy", until: Number.POSITIVE_INFINITY };
      const by = task ? (world.taskInfo[task]?.role ?? holderOf(world, task)?.role ?? null) : null;
      world.verifs = [{ task: task ?? null, command: str(ev.command) ?? null, by, at: str(ev.at) ?? null, ok: null, ms: null, output: null }, ...(world.verifs ?? [])].slice(0, VERIFS_MAX);
      // F12: quien tiene la tarea lleva el cubo al rack y espera; la verificación final: el dron da una vuelta
      if (!task) world.lap = instant ? null : world.t;
      else toRack(world, task, "Verificando…", instant);
      log(world, ev, L`Corre la verificación${task ? L` de ${task}` : L` final`}`, "info");
      break;
    }
    case "verify": {
      const ok = ev.ok !== false;
      world.rack = { state: ok ? "ok" : "fail", until: world.t + 6000 };
      world.lap = null;
      if (ok) world.checks.ok++;
      else world.checks.fail++;
      // Completa la que estaba corriendo (si la Oficina se abrió en el medio y no la vio empezar, la suma igual)
      const out = str(ev.output)?.trim() || null;
      const done = { ok, ms: num(ev.durationMs) ?? null, output: out && out.length > VERIF_OUTPUT_MAX ? `…${out.slice(-VERIF_OUTPUT_MAX)}` : out };
      const list = world.verifs ?? [];
      const running = list.find((v) => v.ok === null && v.task === (task ?? null));
      if (running) Object.assign(running, done);
      else world.verifs = [{ task: task ?? null, command: str(ev.command) ?? null, by: task ? (world.taskInfo[task]?.role ?? null) : null, at: str(ev.at) ?? null, ...done }, ...list].slice(0, VERIFS_MAX);
      if (task) {
        taskInfoOf(world, task).verified = ok;
        const a = holderOf(world, task);
        if (a && isAtRack(world, a)) {
          a.meeting = null;
          if (!instant) {
            say(world, a, ok ? L`✓ Pasó` : L`Falló`, ok ? "ok" : "bad");
            // Pasó: el cubo queda en el rack y, si no tiene otra cosa que hacer, se va a su base (`backTo`). Falló: se
            // lo lleva de vuelta a su puesto
            if (ok) go(a, { kind: "wait", ms: 800 }, { kind: "drop" }, { kind: "home" });
            else go(a, { kind: "wait", ms: 800 }, { kind: "home" }, { kind: "drop" });
          } else Object.assign(a, homePoint(world, a));
        }
      }
      log(world, ev, ok ? L`La verificación pasó` : L`La verificación falló`, ok ? "ok" : "bad");
      break;
    }
    case "tool_limit":
    case "tool_failed":
    case "tool_no_session":
    case "console_storm":
    case "tool_idle":
    case "tool_slow": {
      // F11: la plaquita de la herramienta del puesto muestra qué pasó y gira a la que sigue
      if (!role) break;
      const a = actorFor(world, role, null, task);
      const tool = str(ev.tool) ?? a.tool ?? L`La herramienta`;
      const next = str(ev.next);
      const text = TOOL_TEXT[ev.type](tool, next);
      // Sin cupo: la reserva de esa herramienta se vacía en el panel de consumo (y salta su alarma)
      if (ev.type === "tool_limit" && str(ev.tool)) (world.limits ??= {})[str(ev.tool)!] = { until: str(ev.until) || null, t: instant ? LONG_AGO : world.t };
      if (!next) world.trouble = a.key;
      else if (next !== tool) deedsOf(world, a.role).switched++;
      if (!instant) {
        a.toolFx = { kind: TOOL_FX[ev.type], t: world.t };
        say(world, a, text, next ? "warn" : "bad");
        if (next && next !== tool) beamSwap(world, a, next);
      }
      log(world, ev, `${role}: ${text}${str(ev.message) ? ` (${short(str(ev.message)!, 100)})` : ""}${str(ev.hint) ? `. ${str(ev.hint)}` : ""}`, next ? "warn" : "bad", role);
      break;
    }
    case "escalated":
    case "local_escalated":
    case "tool_rescue": {
      if (!role) break;
      const a = actorFor(world, role, null, task);
      const next = str(ev.to) ?? str(ev.next);
      const text = ev.type === "escalated" ? L`Lo resuelve ${next ?? L`una más capaz`}` : ev.type === "tool_rescue" ? L`Rescate: sigo con ${next ?? L`otra`}` : toolChange(str(ev.model) ?? str(ev.tool), next);
      if (!instant) {
        a.toolFx = { kind: TOOL_FX[ev.type], t: world.t };
        say(world, a, text, ev.type === "escalated" ? "ok" : "warn");
        // El rescate: el dron le trae la herramienta nueva
        if (ev.type === "tool_rescue") droneTo(world, a, "chip", L`Llegó ${next ?? L`otra herramienta`}`);
        else if (next) beamSwap(world, a, next);
      }
      log(world, ev, `${role}: ${text}${str(ev.reason) ? ` (${short(str(ev.reason)!, 100)})` : ""}`, "warn", role);
      break;
    }
    case "waiting_limit": {
      // F11: todas sin cupo: va a su base de carga y duerme hasta que se renueve
      if (!role) break;
      const a = actorFor(world, role, null, task);
      a.state = "sleep";
      a.sleepUntil = str(ev.until);
      for (const tl of Array.isArray(ev.tools) ? ev.tools : []) if (typeof tl === "string") (world.limits ??= {})[tl] = { until: str(ev.until) || null, t: instant ? LONG_AGO : world.t };
      a.meeting = chargerOf(world, a) ?? null;
      if (instant) Object.assign(a, homePoint(world, a));
      else {
        a.toolFx = { kind: "limite", t: world.t };
        say(world, a, L`Espero que se renueve el plan`, "warn");
        if (!a.path.length && !a.plan.length) go(a, { kind: "home" });
      }
      log(world, ev, L`${role} espera que se renueve el plan${str(ev.until) ? ` (${new Date(str(ev.until)!).toLocaleTimeString(gameLocale(), { hour: "2-digit", minute: "2-digit" })})` : ""}`, "warn", role);
      break;
    }
    case "consumption_alert": {
      const kind = str(ev.kind);
      world.gauge = { level: kind === "salida_gigante" ? 0.75 : 0.95, alert: str(ev.text), until: world.t + 30000 };
      if (role && !instant) {
        const a = actorFor(world, role, step, task);
        say(world, a, kind === "salida_gigante" ? L`Uy, salida enorme` : L`Esto consume mucho`, "bad");
        // F19: la alarma gira sobre su puesto
        a.alarm = world.t + 7000;
      }
      log(world, ev, short(str(ev.text) ?? L`Consumo muy alto`, 120), "bad", role);
      break;
    }
    case "task": {
      if (!task) break;
      const status = str(ev.status) ?? "pending";
      const info = taskInfoOf(world, task);
      const was = world.tasks[task];
      world.tasks[task] = status;
      info.title = str(ev.title) ?? info.title;
      info.role = role ?? info.role;
      // Terminada con un motivo: se salteó desde «Cómo seguir» (las que terminan de verdad no traen motivo)
      if (status === "done" && str(ev.reason)) info.skipped = true;
      if (was === status) break;
      // Cerrada (o trabada): lo pendiente de esa tarea ya no espera nada
      if (status === "done" || status === "blocked") resolveLinks(world, (l) => l.task === task, instant);
      // Si un robot todavía iba a mover la tarjeta, el estado nuevo manda (la tarjeta va directo a su columna)
      delete world.held[task];
      const why = status === "blocked" ? str(ev.reason) : null;
      log(
        world,
        ev,
        info.skipped && status === "done" ? L`${task} se salteó` : why ? L`${task} quedó trabada: ${short(why, 200)}` : L`${task} pasó a «${tl(STATUS_LABEL[columnOf(status)])}»`,
        status === "done" ? "ok" : status === "blocked" ? "bad" : "info",
        role,
      );
      // F3: una tarea nueva aparece sola en el pizarrón; quien las arma trabaja en su puesto
      if (was === undefined && status === "pending") postCard(world, task, instant);
      if (instant || was === undefined) break;
      if (status === "running") takeTask(world, task, was);
      else if (status === "done") finishTask(world, task, was);
      else if (status === "blocked") blockTask(world, task, firstLine(str(ev.reason)));
      else glowCard(world, task, status);
      break;
    }
    case "task_phase": {
      // opensoma prepara la copia de trabajo de la tarea (las pantallas del puesto cargan) o la integra (F13: el cubo
      // va al rack, donde se integra y se verifica)
      const a = task ? holderOf(world, task) : null;
      const phase = str(ev.phase);
      if (a && phase === "preparando") a.phase = "preparando";
      if (task && phase === "integrando") toRack(world, task, "Integrando…", instant);
      if (phase === "integrando") log(world, ev, L`${task}: se integra con el resto`, "info");
      break;
    }
    case "merge_combined":
    case "integration_autoresolved":
    case "integration_unblocked": {
      // F13: cómo salió la integración
      const a = task ? holderOf(world, task) : null;
      const text =
        ev.type === "merge_combined" ? "Se juntaron las dos versiones: no hace falta volver a revisar" : ev.type === "integration_autoresolved" ? "Conflictos de archivos generados: resueltos solos" : "Había archivos sin guardar: se guardaron y siguió";
      if (a && !instant) say(world, a, ev.type === "merge_combined" ? L`Se juntaron las dos versiones` : L`Resuelto solo`, "ok", 4000);
      log(world, ev, `${task ?? L`La integración`}: ${text}`, "ok", a?.role ?? null);
      break;
    }
    case "branch_integrated": {
      // F5: la tarea trae una rama: el dron se la lleva al que la va a trabajar; con conflictos, sus pantallas los muestran
      const a = task ? holderOf(world, task) : null;
      const files = Array.isArray(ev.conflicts) ? ev.conflicts.length : 0;
      if (a) {
        if (files) a.phase = "conflicto";
        if (!instant) droneTo(world, a, "branch", files ? L`Rama con ${files} conflicto(s)` : L`Llegó ${str(ev.ref) ?? L`la rama`}`);
      }
      log(world, ev, L`${task}: se integró ${str(ev.ref) ?? L`una rama`}${files ? L` con ${files} conflicto(s) para resolver` : ""}`, files ? "warn" : "info");
      break;
    }
    case "close_task": {
      // F15: la tarjeta del cierre en el pizarrón
      if (!task) break;
      const info = taskInfoOf(world, task);
      info.title ??= "Cierre";
      info.role = role ?? info.role;
      world.tasks[task] ??= "running";
      if (!instant) {
        world.boardNote = { text: L`Cierre`, until: world.t + 15000 };
        glowCard(world, task, "running");
      }
      log(world, ev, L`${role ?? L`El cierre`} arranca el cierre (${task})`, "info", role);
      break;
    }
    case "close_task_done": {
      if (!task) break;
      world.tasks[task] = "done";
      if (!instant) cardSettled(world, task, "done");
      log(world, ev, L`${role ?? L`El cierre`} terminó ${task}`, "ok", role);
      break;
    }
    case "role_changed": {
      if (!role) break;
      for (const a of world.actors.filter((x) => x.role === role)) {
        const next = str(ev.tool) ?? a.tool;
        const changed = Boolean(next && a.tool && next !== a.tool);
        a.lookBase ??= a.tool ?? next;
        a.tool = next;
        a.model = str(ev.model);
        // F11: la cambiaste vos: la plaquita gira con tu color y, si cambió la herramienta, el robot va al ascensor, se
        // va en el haz y **vuelve otro**: otro modelo y otro color (`lookShift`). Si no puede caminar ahora (está
        // trabajando, dormido, se fue), cambia en su lugar
        if (!instant) a.toolFx = { kind: "vos", t: world.t };
        if (!changed) continue;
        if (!instant && beamSwap(world, a, next ?? "")) a.lookNext = next;
        else a.lookTool = next;
      }
      log(world, ev, L`${role} ahora usa ${str(ev.tool) ?? L`otra herramienta`}${str(ev.model) ? ` (${str(ev.model)})` : ""}`, "info", role);
      break;
    }
    case "guidance": {
      // F20: Vos le deja una nota en su puesto
      const to = str(ev.to);
      const first = to?.split(",")[0]?.trim() ?? null;
      const a = first ? world.actors.find((x) => (x.role === first || x.key === first) && !x.away) : null;
      if (a && !instant)
        bossDo(world, [
          { kind: "pick", task: "", carry: "note" },
          { kind: "go", to: besides(world, a) },
          { kind: "anim", row: 4, ms: 900 },
          { kind: "drop" },
          { kind: "sayTo", key: a.key, text: L`Nota: ${firstLine(str(ev.text)) ?? L`una indicación`}`, tone: "info" },
        ]);
      log(world, ev, L`Le diste una indicación a ${to ?? L`el equipo`}${str(ev.text) ? `: ${short(str(ev.text)!, 90)}` : ""}`, "info", first);
      break;
    }
    case "step_handoff":
    case "step_returned": {
      // F21: tomaste el control: Vos va al puesto y el robot se corre; al devolverlo, vuelve el robot
      if (!role) break;
      const a = actorFor(world, role, step, task);
      if (ev.type === "step_handoff") {
        world.boss.at = a.key;
        a.aside = true;
        if (instant) {
          Object.assign(a, homePoint(world, a));
          world.boss.busy = true;
          world.boss.inside = true;
          world.boss.doorOpen = true;
          Object.assign(world.boss, world.desks[a.desk].seat);
        } else {
          say(world, a, L`Tomaste el control`, "info");
          go(a, { kind: "home" });
          bossDo(world, [{ kind: "go", to: world.desks[a.desk].seat }, { kind: "anim", row: 4, ms: 600000 }], true);
        }
      } else {
        world.boss.at = null;
        a.aside = false;
        if (instant) {
          Object.assign(a, homePoint(world, a));
          world.boss.busy = false;
          world.boss.plan = [];
          world.boss.inside = true;
          world.boss.doorOpen = false;
          Object.assign(world.boss, bossHome(world));
        } else {
          // Deja de escribir en el puesto (también si todavía no había empezado) y se va
          world.boss.anim = null;
          world.boss.wait = 0;
          world.boss.plan = world.boss.plan.filter((p) => p.kind !== "anim");
          bossDo(world, [{ kind: "aside", key: a.key, on: false }]);
          say(world, a, L`Sigo yo`, "info");
        }
      }
      log(world, ev, ev.type === "step_handoff" ? L`Tomaste el control de ${role}` : L`Le devolviste el control a ${role}`, "info", role);
      break;
    }
    case "deliverable":
    case "pr_opened": {
      // F17: quien entrega junta lo hecho del pizarrón en un paquete y lo saca por la ventana
      const value = str(ev.value) ?? str(ev.url) ?? "";
      if (isRole(world, role)) deedsOf(world, role).delivered++;
      const who = (role && world.actors.find((x) => x.role === role && !x.away)) || null;
      if (!instant && who && canWalk(who)) {
        for (const id of Object.keys(world.tasks)) if (world.tasks[id] === "done") glowCard(world, id, "done");
        say(world, who, L`Armo la entrega`, "info");
        go(
          who,
          { kind: "go", to: boardSpot(world, who) },
          { kind: "pick", task: "entrega", carry: "package" },
          { kind: "go", to: windowSpots(world).inside },
          { kind: "ship" },
          { kind: "say", text: L`¡Entregado!`, tone: "ok" },
          { kind: "home" },
        );
        world.delivered = { text: L`Entregado: ${short(value, 60)}`, until: Number.POSITIVE_INFINITY };
      } else if (!instant) {
        world.flight = { out: true, start: world.t };
        world.delivered = { text: L`Entregado: ${short(value, 60)}`, until: world.t + 9000 };
        if (who) say(world, who, L`¡Entregado!`, "ok");
      }
      log(world, ev, L`Entrega: ${short(value, 90)}`, "ok", role);
      break;
    }
    case "delivery_skipped": {
      const who = role ? world.actors.find((x) => x.role === role && !x.away) : null;
      const why = firstLine(str(ev.reason));
      if (who && !instant) say(world, who, L`La entrega no aplica${why ? `: ${why}` : ""}`, "warn", 6000);
      log(world, ev, L`La entrega de ${role ?? L`la sesión`} no aplica${str(ev.reason) ? `: ${short(str(ev.reason)!, 100)}` : ""}`, "warn", role);
      break;
    }
    case "dispatch_started": {
      // F4: el pizarrón dice que se está decidiendo quiénes intervienen
      if (!instant) {
        world.boardNote = { text: L`${task ?? L`El pedido`}: ¿quiénes intervienen?`, until: world.t + 8000 };
      }
      log(world, ev, L`Se decide quiénes intervienen en ${task ?? L`el pedido`}`, "info");
      break;
    }
    case "dispatch": {
      const route = Array.isArray(ev.route) ? ev.route.filter((x): x is string => typeof x === "string") : [];
      const added = Array.isArray(ev.added) ? ev.added.filter((x): x is string => typeof x === "string") : [];
      const text = route.length ? `${task ?? L`Pedido`}: ${route.join(" → ")}${added.length ? ` (+${added.join(", ")})` : ""}` : L`${task ?? L`Pedido`}: recorrido completo del equipo`;
      if (!instant) world.boardNote = { text, until: world.t + 9000 };
      log(world, ev, `${text}${str(ev.reason) ? ` — ${short(str(ev.reason)!, 100)}` : ""}`, "info");
      break;
    }
    case "report": {
      // F18: el informe final, como holograma sobre la mesa (tocándolo se lee)
      world.table.report = true;
      log(world, ev, L`El informe final está listo (tocá la mesa para leerlo)`, "ok");
      break;
    }
    case "run_status": {
      const status = str(ev.status) ?? world.status;
      const was = world.status;
      const reason = str(ev.reason) ?? "";
      // Detenida o frenada: el paso que estaba en curso se cortó (opensoma lo rehace al retomar) y no llega su
      // `step_finished`; sin esto, ese robot quedaba «trabajando» en su puesto para siempre, aun con la sesión retomada
      if (status === "stopped" || status === "failed") cutSteps(world, str(ev.at));
      setStatus(world, status, instant);
      if (status === "done") resolveLinks(world, () => true, instant);
      // F18: retomada: las luces vuelven a subir
      if (!instant && status === "running" && was !== "running") world.entrance = world.t;
      // F2: quien arma las tareas dijo «nada pendiente»
      const planner = world.lastPlanner ? world.actors.find((x) => x.key === world.lastPlanner) : null;
      if (!instant && planner && /nada pendiente/i.test(reason)) say(world, planner, status === "running" ? L`Me piden que lo revise` : L`No había nada que hacer`, status === "running" ? "warn" : "ok", 6000);
      // Se frenó: el robot del rol donde se frenó queda con su "!"
      if (status === "failed" || status === "blocked") {
        const t = world.trouble ? world.actors.find((x) => x.key === world.trouble) : null;
        if (t && t.state !== "work") t.state = "blocked";
      }
      // F18: terminó bien: Vos entra y festeja con el equipo
      if (!instant && status === "done" && was !== "done")
        bossDo(world, [
          { kind: "anim", row: 8, ms: 900 },
          { kind: "go", to: { x: world.room.board.x + 2.5, y: 2.6 } },
          { kind: "anim", row: 7, ms: 6000 },
        ]);
      const label: Record<string, [string, Tone]> = {
        done: [L`¡La sesión terminó!`, "ok"],
        failed: [L`La sesión se frenó con un error`, "bad"],
        stopped: [L`La sesión se detuvo`, "warn"],
        blocked: [L`La sesión quedó trabada`, "bad"],
        waiting_approval: [L`La sesión espera tu aprobación`, "warn"],
        running: [was !== "running" ? L`La sesión siguió` : "", "info"],
      };
      const l = label[status];
      if (l && l[0]) log(world, ev, reason && status !== "done" ? `${l[0]}: ${short(reason, 120)}` : l[0], l[1]);
      break;
    }
    default:
      world.version--;
  }
}

/** Los pasos de la sesión que quedaron a medias (al detenerla o frenarse) se dan por cortados: el robot queda libre. */
function cutSteps(world: OfficeWorld, at: string | null) {
  for (const a of world.actors) {
    if (a.state !== "work" || a.chatWork) continue;
    a.state = "idle";
    a.idleSince = world.t;
    a.step = null;
    a.phase = null;
    a.last = L`Paso cortado`;
    termLine(a, "fail", L`Paso cortado`, at);
  }
}

/** ¿Está planificando ahora (su paso en la mesa sigue)? */
function isPlannerNow(world: OfficeWorld, a: Actor): boolean {
  return a.state === "work" && !a.task && isPlanner(world, a.role, null);
}

/** ¿Está en el rack (verificando o integrando)? */
export function isAtRack(world: OfficeWorld, a: Actor): boolean {
  return Boolean(a.meeting && Math.abs(a.meeting.x - rackSpot(world).x) < 0.01 && Math.abs(a.meeting.y - rackSpot(world).y) < 0.01);
}

/** Frente al rack (donde se verifica y se integra). */
function rackSpot(world: OfficeWorld): Pt {
  return { x: world.room.rack.x + 0.6, y: world.room.rack.y + 0.8 };
}

/**
 * F12 / F13: quien tiene la tarea lleva su cubo al rack y espera ahí (verificando o integrando). `instant` (la Oficina
 * se abrió o se puso al día en medio de la verificación): ya está ahí, esperando. Si no, durante los minutos que
 * tardan los tests nadie estaría en el rack y parecería que la sesión se frenó.
 */
function toRack(world: OfficeWorld, task: string, text: string, instant = false) {
  const a = holderOf(world, task);
  if (!a || (a.state === "work" && a.task !== task) || isAtRack(world, a)) return;
  a.meeting = rackSpot(world);
  a.carrying = task;
  a.carryKind = "task";
  if (instant) {
    a.path = [];
    a.plan = [];
    Object.assign(a, a.meeting);
    return;
  }
  say(world, a, text, "info", 3000);
  // (Si solo iba caminando, por ejemplo a su base de carga, cambia de rumbo: ahora su lugar es el rack)
  if (!a.plan.length) go(a, { kind: "home" });
}

/**
 * F3: una tarea nueva aparece sola en «Por hacer» (con un brillo) mientras quien las arma trabaja en su computadora:
 * si estaba planificando en la mesa, vuelve a su puesto.
 */
function postCard(world: OfficeWorld, task: string, instant = false) {
  if (!instant) glowCard(world, task, "pending");
  const poster = world.lastPlanner ? world.actors.find((x) => x.key === world.lastPlanner && !x.away) : null;
  if (!poster || !poster.meeting || isAtRack(world, poster) || poster.state !== "work") return;
  poster.meeting = null;
  if (instant) return;
  say(world, poster, L`Armo las tareas`, "info");
  if (!poster.plan.length) go(poster, { kind: "home" });
}

/** Lo que le llega a un robot desde afuera de la sala (una herramienta de respaldo, una devolución): directo, con su globito. */
function flyTo(world: OfficeWorld, from: Pt, to: Actor, carry: CarryKind, text: string) {
  void from;
  say(world, to, text, carry === "back" ? "warn" : "info", 4000);
}

/**
 * Un chat con la persona empezó o terminó (lo avisa la pantalla, que es la que sigue el chat). Al empezar, el agente
 * va a su puesto y se pone a trabajar (si estaba libre, festejando o trabado); al terminar, si fue el chat el que lo
 * puso a trabajar, vuelve a quedar libre (o a festejar, si la sesión terminó).
 */
/**
 * ¿Ese agente está con un paso de la sesión? (No cuenta si lo puso a trabajar un chat.) Mientras tanto no se le puede
 * escribir: devuelve en qué tarea está, o `null` si está libre.
 */
export function busyWith(world: OfficeWorld, role: string): { task: string | null } | null {
  const a = world.actors.find((x) => x.key === role) ?? world.actors.find((x) => x.role === role);
  return a && a.state === "work" && !a.chatWork ? { task: a.task } : null;
}

/** Le quisiste escribir a un agente ocupado: te avisa desde su puesto, sin dejar de trabajar. */
export function knockBusy(world: OfficeWorld, role: string) {
  const a = world.actors.find((x) => x.key === role) ?? world.actors.find((x) => x.role === role);
  if (!a) return;
  say(world, a, a.task ? L`Estoy con ${a.task}: termino y te atiendo` : L`Estoy ocupado: termino y te atiendo`, "warn", 3500);
  world.version++;
}

/**
 * Lo que hizo un rol en la sesión y no queda en las tareas: cuántas veces devolvió un trabajo para corregir, respondió
 * la consulta de un compañero, consultó, siguió con una herramienta de respaldo y entregó, y qué cartas usó (sus ids).
 */
export type Deeds = { returned: number; answered: number; asked: number; switched: number; delivered: number; cards: string[] };

function deedsOf(world: OfficeWorld, role: string): Deeds {
  return ((world.deeds ??= {})[role] ??= { returned: 0, answered: 0, asked: 0, switched: 0, delivered: 0, cards: [] });
}
/** ¿Es un rol del equipo? (la verificación, la integración u opensoma también devuelven y preguntan, y no son agentes). */
const isRole = (world: OfficeWorld, role: string | null): role is string => Boolean(role && world.actors.some((a) => a.role === role));

/** Una carta usada: un poder (una skill) o un objeto (una integración). */
export type CardFx = { kind: "poder" | "objeto"; id: string; name: string; t: number };
/** Lo que tiene un rol en su mazo, para reconocerlo en lo que hace. */
export type RoleDeck = { skills: { id: string; name: string }[]; mcp: { id: string; name: string }[] };
/** Cuánto se ve la carta sobre el robot. */
export const CARD_FX_MS = 3200;
/** El servidor de opensoma (el tablero) lo usan todos todo el tiempo: no es una carta. */
const OWN_MCP = "opensoma";

/** La pantalla avisa qué cartas tiene cada rol (ver `OfficeWorld.cards`). */
export function setCards(world: OfficeWorld, cards: Record<string, RoleDeck> | null) {
  world.cards = cards ?? undefined;
}

/**
 * Qué carta usa un agente según una línea de su actividad (lo que informa su herramienta), o `null`:
 * - un **poder**: abre el `SKILL.md` de una skill (cualquier herramienta) o la pide con «Skill <nombre>» (Claude Code);
 * - un **objeto**: llama a una integración. Claude Code y Cursor las nombran `mcp__<servidor>__<acción>`; Codex,
 *   `<servidor>.<acción>`, y OpenCode, `<servidor>_<acción>`: estas dos formas se parecen a un archivo o a una
 *   herramienta cualquiera, así que solo valen si el rol tiene esa integración (`mine`).
 */
export function cardOfActivity(text: string, mine?: RoleDeck | null): Omit<CardFx, "t"> | null {
  const skill = text.match(/(?:^|[\\/\s"'])skills[\\/]([\w.-]+)[\\/]SKILL\.md/i)?.[1] ?? text.match(/^Skill\s+([\w.:-]+)/)?.[1] ?? null;
  if (skill) {
    // Instalada con el pack adelante (`java--code-review`) o nombrada sin él: es la misma
    const tail = (s: string) => s.split("--").pop()!.toLowerCase();
    const known = mine?.skills.find((s) => s.id === skill || tail(s.id) === tail(skill));
    return { kind: "poder", id: known?.id ?? skill, name: known?.name ?? skill };
  }
  const first = text.split(/\s/, 1)[0];
  const server = first.match(/^mcp__(.+?)__\w/)?.[1] ?? null;
  const norm = (s: string) => s.toLowerCase().replace(/-/g, "_");
  if (server) {
    if (norm(server) === OWN_MCP) return null;
    const known = mine?.mcp.find((m) => norm(m.id) === norm(server));
    // Con el mazo a la vista, una integración que el rol no tiene no es una carta suya (un servidor de la herramienta)
    return mine && !known ? null : { kind: "objeto", id: known?.id ?? server, name: known?.name ?? server };
  }
  const low = norm(first);
  const known = mine?.mcp.find((m) => low.startsWith(`${norm(m.id)}.`) || low.startsWith(`${norm(m.id)}_`));
  return known ? { kind: "objeto", id: known.id, name: known.name } : null;
}

/**
 * El principio de una respuesta del chat, en texto plano y de un renglón (sin los signos de Markdown ni los bloques de
 * código), para el globo que aparece sobre el robot: lo completo se lee en el chat.
 */
export function chatExcerpt(text: string, max = 180): string {
  const plain = text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/[*_`~]+/g, "")
    .replace(/^\s*\|?[-:| ]{3,}\|?\s*$/gm, " ");
  return short(plain, max);
}

/**
 * Una línea de la actividad de una herramienta, prolija para mostrarla en un renglón: las rutas enteras quedan en sus
 * dos últimos tramos (lo que importa es el archivo, y al cortar el renglón se perdía), una integración
 * «mcp__servidor__acción» queda «servidor · acción», y lo que es interno de la herramienta (buscar sus propias
 * herramientas) no se muestra (`null`).
 */
export function tidyActivity(text: string): string | null {
  const one = text.replace(/\s+/g, " ").trim();
  if (!one || /^(ToolSearch|TodoWrite)\b/.test(one)) return null;
  return one
    .replace(/\bmcp__(.+?)__(\w+)/g, "$1 · $2")
    .replace(/(?:[A-Za-z]:)?(?:[\\/][^\\/\s"'|]+){3,}[\\/]?/g, (p) => p.split(/[\\/]/).filter(Boolean).slice(-2).join("/"));
}

/**
 * Lo que el agente va haciendo para responderte (lo informa su herramienta: «Read src/app.ts»): lo dice en un globito
 * desde su puesto, así la espera se ve en el juego. Solo mientras responde un chat.
 */
export function chatDoing(world: OfficeWorld, role: string, text: string) {
  const a = world.actors.find((x) => x.key === role) ?? world.actors.find((x) => x.role === role);
  const line = tidyActivity(text);
  if (!a || !a.chatting || !line) return;
  a.last = short(line, 60);
  say(world, a, line, "info", 5000);
  world.version++;
}

/**
 * `answer`: al terminar, lo que respondió (su robot dice cómo empieza; sin eso, «¡Te respondí!»).
 */
export function setChatting(world: OfficeWorld, role: string, on: boolean, answer?: string | null) {
  const a = world.actors.find((x) => x.key === role) ?? world.actors.find((x) => x.role === role);
  if (!a || a.chatting === on) return;
  a.chatting = on;
  world.version++;
  if (on) {
    if (a.state === "idle" || a.state === "party" || a.state === "blocked") {
      a.state = "work";
      a.chatWork = true;
    }
    a.last = L`Responde tu chat`;
    a.carrying = null;
    say(world, a, L`Voy con tu pedido`, "info", 3000);
    go(a, { kind: "home" });
    return;
  }
  if (!a.chatWork) return;
  a.chatWork = false;
  if (a.state !== "work") return;
  a.state = world.status === "done" ? "party" : "idle";
  a.idleSince = world.t;
  a.last = L`Respondió tu chat`;
  const said = answer ? chatExcerpt(answer) : "";
  say(world, a, said || L`¡Te respondí!`, "ok", said ? 6000 : 3000);
  go(a, { kind: "home" });
}

/** Cambia el estado de la sesión: al terminar bien, todos al festejo; al frenarse, cada uno a su silla. */
/**
 * La luz de ambiente de la oficina: cómo va la sesión, de un vistazo y aun de lejos. Verde si terminó bien, roja
 * (latiendo) si se frenó, amarilla (latiendo) si te espera (aprobación o consultas), violeta si alguien se quedó sin
 * cupo, gris si la detuviste, cian mientras trabajan y un azul calmo si no pasa nada. Va de lo más urgente a lo menos.
 */
export type Ambient = { mood: "done" | "fail" | "stop" | "you" | "quota" | "work" | "calm"; color: string; pulse: boolean };
export function ambientOf(world: OfficeWorld): Ambient {
  const here = world.actors.filter((a) => !a.away);
  if (world.status === "done") return { mood: "done", color: "#4ade80", pulse: false };
  if (world.status === "failed" || world.status === "blocked") return { mood: "fail", color: "#ff5a5a", pulse: true };
  if (world.status === "stopped") return { mood: "stop", color: "#8a94a8", pulse: false };
  if (world.gate || world.questions > 0 || here.some((a) => a.state === "door" || a.asking > 0)) return { mood: "you", color: "#f6c945", pulse: true };
  if (here.some((a) => a.state === "sleep")) return { mood: "quota", color: "#a78bfa", pulse: false };
  if (here.some((a) => a.state === "work")) return { mood: "work", color: "#3ee6f0", pulse: false };
  return { mood: "calm", color: "#7cc4ff", pulse: false };
}

export function setStatus(world: OfficeWorld, status: string, instant = false) {
  const was = world.status;
  world.status = status;
  if (status === "done" && was !== "done") {
    world.gate = null;
    world.questions = 0;
    for (const a of world.actors) {
      a.state = "party";
      a.asking = 0;
      a.carrying = null;
      a.meeting = null;
      a.room = null;
      a.aside = false;
      if (instant) Object.assign(a, homePoint(world, a));
      else go(a, { kind: "home" });
    }
  } else if (["failed", "stopped", "blocked"].includes(status)) {
    for (const a of world.actors) if (a.state === "work" || a.state === "party") a.state = "idle";
  }
}

// ── Animación ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Deja a cada uno en su lugar, sin caminar (después de aplicar la historia de una sesión de una sola vez). */
export function settle(world: OfficeWorld) {
  for (const a of world.actors) {
    a.plan = [];
    a.path = [];
    a.wait = 0;
    a.carrying = null;
    a.bubble = null;
    a.spawn = null;
    a.arrive = false;
    a.beam = null;
    a.waitSince = null;
    Object.assign(a, homePoint(world, a));
    a.facing = a.state === "work" ? "back" : "front";
  }
  world.fx = [];
  world.held = {};
  world.drone = null;
  world.tubes = [];
  // El piso, limpio, y el robot de limpieza durmiendo en su base
  world.scraps = [];
  world.sparks = [];
  if (world.cleaner) world.cleaner = newCleaner(world);
  world.lap = null;
  world.flight = null;
  world.table.titleUntil = 0;
  // Vos: si tomaste el control de un paso, está en ese puesto; si no, no está
  const b = world.boss;
  b.plan = [];
  b.path = [];
  b.wait = 0;
  b.anim = null;
  b.reading = null;
  b.carrying = null;
  b.lounge = null;
  b.cup = false;
  const at = b.at ? world.actors.find((x) => x.key === b.at) : null;
  b.busy = Boolean(at);
  // (ya entró: está adentro, en su lugar)
  b.inside = true;
  b.doorOpen = false;
  Object.assign(b, at ? world.desks[at.desk].seat : bossHome(world));
  if (at) b.anim = 4;
  if (at) b.animUntil = Number.POSITIVE_INFINITY;
}

const CONFETTI = ["#f6c945", "#5fb3ff", "#ff6b8b", "#5fdc8a", "#c38cff"];
/** Cuánto dura la vuelta grande del dron (verificación final) y el vuelo del paquete por la ventana. */
const LAP_MS = 9000;
export const FLIGHT_MS = 1800;

/** Los pasos que pueden hacer tanto un robot como Vos (`who` es la clave del que los hace, o "vos"). */
function runShared(world: OfficeWorld, p: PlanStep, who: string) {
  if (p.kind === "sayTo") {
    const b = world.actors.find((x) => x.key === p.key);
    if (b) say(world, b, p.text, p.tone, 3500);
  } else if (p.kind === "table") {
    // Deja un cubo en la mesa (la orden: el título flota encima unos segundos)
    if (!world.table.cubes.includes(p.cube)) world.table.cubes.push(p.cube);
    if (p.cube === "order") world.table.titleUntil = world.t + 9000;
    if (who === "vos") world.boss.carrying = null;
  } else if (p.kind === "visitOut") visitOut(world);
  else if (p.kind === "bossSay") world.boss.say = { text: p.text, until: world.t + 4500, tone: p.tone };
  else if (p.kind === "release") {
    const b = world.actors.find((x) => x.key === p.key);
    if (b && b.asking === 0) leaveMeeting(world, b, 1200);
  } else if (p.kind === "aside") {
    const b = world.actors.find((x) => x.key === p.key);
    if (b) {
      b.aside = p.on;
      if (!b.path.length && !b.plan.length) go(b, { kind: "home" });
    }
  } else if (p.kind === "collect") {
    // El cierre: el cubo del otro vuela hacia quien cierra
    const a = world.actors.find((x) => x.key === who);
    const b = world.actors.find((x) => x.key === p.key);
    if (a) {
      a.carrying = "cierre";
      a.carryKind = "task";
    }
    if (b) say(world, b, L`Te paso lo mío`, "info", 1800);
  } else if (p.kind === "ship") {
    // La entrega sale por la ventana
    const a = world.actors.find((x) => x.key === who);
    if (a) a.carrying = null;
    world.flight = { out: true, start: world.t };
    if (world.delivered) world.delivered.until = world.t + 9000;
  }
}

/** Cuándo puede entrar Vos por primera vez a tomarse un café, cada cuánto como mucho y cuánto se queda. */
const LOUNGE_MS = 30000;

/** Vos camina y hace sus animaciones (como los robots, pero con sus pasos). Una vez que entró, no sale de la oficina. */
function tickBoss(world: OfficeWorld, step: number, rand: () => number = Math.random) {
  const b = world.boss;
  if (b.anim !== null && b.animUntil <= world.t) b.anim = null;
  if (b.reading && b.reading.until <= world.t) b.reading = null;
  // Lo que quedó para después de la llamada
  if (b.later?.length && !heldCall(world) && !b.busy) {
    const later = b.later;
    b.later = [];
    for (const l of later) bossDo(world, l.steps, l.stay);
  }
  if (!b.busy && !b.plan.length && !b.path.length && b.wait <= 0) {
    const stays = bossStays(world);
    // El rato de café: sentado, mira trabajar al equipo; si se levantó para algo y le queda tiempo, vuelve al sillón
    if (b.lounge && b.lounge.until > world.t) {
      // Ya se tomó el café: pasa a otro lugar de la cocina (a sentarse, a jugar, a buscar algo)
      if (b.lounge.seated && !b.lounge.moved && world.t - (b.lounge.since ?? world.t) > 9000) {
        const next = pickLounge(world, rand, false);
        if (next !== undefined) {
          b.lounge.spot = next;
          b.lounge.seated = false;
        }
        b.lounge.moved = true;
      }
      if (!b.lounge.seated) b.plan.push({ kind: "go", to: sofaFront(world) }, { kind: "sit" });
      else return;
    } else if (b.lounge) {
      // Se terminó el rato libre: si lo necesitan, espera en su lugar; si no, sale (abajo)
      b.lounge = null;
      if (stays && b.inside) b.plan.push({ kind: "home" });
    }
    if (b.plan.length) {
      /* ya tiene a dónde ir */
    }
    // Todavía no entró: entra por su puerta. Una vez adentro **ya no sale**: antes salía cada vez que no lo
    // necesitaban y volvía a entrar a cada rato, y la oficina parecía una puerta giratoria
    else if (!b.inside) b.plan.push(...ENTER);
    // (su lugar cambió: lo esperan en la sala de reuniones, o ya terminó ahí)
    else if (stays && b.inside && !b.lounge && !b.at && Math.hypot(b.x - bossHome(world).x, b.y - bossHome(world).y) > 0.2) b.plan.push({ kind: "home" });
    // Nadie lo necesita: pasa el rato en la cocina, de un lugar a otro (un café, un sillón, una mesa, la consola, la
    // heladera…), como el equipo cuando descansa. Sin cocina, se queda en su lugar
    else if (!stays && b.inside && !b.at && world.kitchen) {
      b.lounge = { until: world.t + LOUNGE_MS + rand() * 25000, seated: false, spot: pickLounge(world, rand, rand() < 0.35) };
      b.plan.push({ kind: "go", to: sofaFront(world) }, { kind: "sit" });
    } else if (!stays && b.inside && !b.at && Math.hypot(b.x - bossHome(world).x, b.y - bossHome(world).y) > 0.2) b.plan.push({ kind: "home" });
  }
  if (b.wait > 0) {
    b.wait -= step;
    return;
  }
  while (!b.path.length && b.plan.length && b.wait <= 0) {
    const p = b.plan.shift()!;
    if (p.kind === "go") b.path = route(world, b, p.to);
    else if (p.kind === "home") b.path = route(world, b, bossHome(world));
    else if (p.kind === "wait") b.wait = p.ms;
    else if (p.kind === "anim") {
      b.anim = p.row;
      b.animUntil = world.t + p.ms;
      b.wait = Math.min(p.ms, 60000);
    } else if (p.kind === "read") {
      // Lee la tarjeta mirando la tablet (fila 1: quieto, mirándola), con el globito «cargando» arriba
      b.reading = { task: p.task, status: p.status, until: world.t + p.ms };
      b.anim = 1;
      b.animUntil = world.t + p.ms;
      b.wait = p.ms;
    } else if (p.kind === "pick") b.carrying = p.carry;
    else if (p.kind === "drop") b.carrying = null;
    else if (p.kind === "hide") {
      b.busy = false;
      b.anim = null;
      b.reading = null;
      b.carrying = null;
    } else if (p.kind === "door") b.doorOpen = p.open;
    else if (p.kind === "enter") {
      b.inside = true;
      b.doorOpen = true;
      Object.assign(b, bossDoorway(world));
      b.dir = { x: 0, y: 1 };
    } else if (p.kind === "leave") {
      b.inside = false;
      b.cup = false;
      b.lounge = null;
    } else if (p.kind === "bossCup") b.cup = true;
    else if (p.kind === "file") {
      world.cabinet = { by: "vos", since: world.t, until: world.t + p.ms };
      b.wait = p.ms;
    }
    else if (p.kind === "sit") {
      if (b.lounge) {
        b.lounge.seated = true;
        b.lounge.since = world.t;
        // (se hizo un café: se lo lleva en la mano el resto del rato)
        if (bossLounge(world)?.spot.kind === "cafe") b.cup = true;
        Object.assign(b, sofaSeat(world));
        b.dir = { x: 0, y: 1 };
      }
    } else runShared(world, p, "vos");
  }
  if (b.path.length) {
    const target = b.path[0];
    const dx = target.x - b.x;
    const dy = target.y - b.y;
    const dist = Math.hypot(dx, dy);
    const move = SPEED * 1.1 * step;
    if (dist <= move) {
      b.x = target.x;
      b.y = target.y;
      b.path.shift();
    } else {
      b.x += (dx / dist) * move;
      b.y += (dy / dist) * move;
    }
    b.dir = { x: dx, y: dy };
    b.walkPhase += step;
  }
}

// ── El robot de limpieza ─────────────────────────────────────────────────────────────────────────────────────────

const CLEANER_SPEED = 0.0024; // baldosas por ms (un poco más lento que los robots: va barriendo)
const SWEEP_MS = 1600;
const HAPPY_MS = 1000;
/** Cuánto tarda una chispa del piso al pizarrón. */
export const SPARK_MS = 1100;
/** Cuánto tarda la aspiradora en tragarse un papelito (va en espiral hacia ella) antes de que salga la chispa. */
export const SUCK_MS = 520;
/** Hasta dónde llega barriendo sin moverse (en baldosas). */
const SWEEP_REACH = 1.3;

/**
 * Dónde está su base: a la derecha de la mesa holográfica, que siempre entra en la pantalla (en el rincón de adelante
 * quedaba fuera de cuadro: la cámara corta el piso vacío de adelante).
 */
export function dockOf(world: OfficeWorld): Pt {
  // (más adelante que la sala de reuniones, contra el borde)
  return { x: world.room.gx - 0.8, y: Y0 + 7.4 };
}

function newCleaner(world: OfficeWorld): Cleaner {
  return { ...dockOf(world), path: [], mode: "dock", until: 0, next: 0, walkPhase: 0, dir: { x: 0, y: 1 } };
}

/** El robot de limpieza como está (o durmiendo en su base, si todavía no salió nunca). */
export function cleanerOf(world: OfficeWorld): Cleaner {
  return world.cleaner ?? newCleaner(world);
}

/** Un número fijo a partir de un texto (los papelitos caen siempre igual para la misma tarea). */
function seed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** El papelito más cercano a `p`. */
function nearestScrap(world: OfficeWorld, p: Pt): Scrap | null {
  let best: Scrap | null = null;
  let d = Infinity;
  for (const s of world.scraps ?? []) {
    const k = Math.hypot(s.x - p.x, s.y - p.y);
    if (k < d) [best, d] = [s, k];
  }
  return best;
}

/** Va hacia donde hay papelitos (o vuelve a su base). */
function cleanerGo(world: OfficeWorld, c: Cleaner, to: Pt, mode: "go" | "home") {
  c.mode = mode;
  c.path = route(world, c, to);
}

/** Barre, festeja y vuelve; las chispas vuelan al pizarrón. */
function tickCleaner(world: OfficeWorld, step: number) {
  if (world.sparks?.length) world.sparks = world.sparks.filter((k) => world.t - k.start < SPARK_MS);
  const scraps = world.scraps ?? [];
  if (!world.cleaner && !scraps.length) return;
  const c = (world.cleaner ??= newCleaner(world));
  const target = nearestScrap(world, c);
  // Dormido (o volviendo): si aparecen papelitos, sale
  if ((c.mode === "dock" || c.mode === "home") && target) cleanerGo(world, c, target, "go");
  if (c.path.length) {
    const p = c.path[0];
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const dist = Math.hypot(dx, dy);
    const move = CLEANER_SPEED * step;
    if (dist <= move) {
      c.x = p.x;
      c.y = p.y;
      c.path.shift();
    } else {
      c.x += (dx / dist) * move;
      c.y += (dy / dist) * move;
    }
    if (dist > 0.0001) c.dir = { x: dx / dist, y: dy / dist };
    c.walkPhase += step;
    if (c.path.length) return;
    // Llegó
    if (c.mode === "home") {
      c.mode = "dock";
      return;
    }
    c.mode = "sweep";
    c.until = world.t + SWEEP_MS;
    c.next = world.t + 250;
    return;
  }
  if (c.mode === "sweep") {
    const near = target && Math.hypot(target.x - c.x, target.y - c.y) <= SWEEP_REACH ? target : null;
    // De a uno: cada papelito barrido se va como una chispa a la columna «Hechas» del pizarrón
    if (near && world.t >= c.next) {
      scraps.splice(scraps.indexOf(near), 1);
      (world.sparks ??= []).push({ x: c.x, y: c.y, start: world.t + SUCK_MS, color: near.color, from: { x: near.x, y: near.y }, rot: near.rot });
      c.next = world.t + 260;
    }
    if (near || world.t < c.until) return;
    if (target) return cleanerGo(world, c, target, "go");
    c.mode = "happy";
    c.until = world.t + HAPPY_MS;
    return;
  }
  if (c.mode === "happy" && world.t >= c.until) cleanerGo(world, c, dockOf(world), "home");
}

// ── El teletransportador y la máquina de café ────────────────────────────────────────────────────────────────────

/** Si `applyEvent` está armando lo que ya pasó (sin animar): las copias nuevas quedan en su puesto. */
let instantNow = false;

/** Cuánto dura el teletransporte (se desvanece la primera mitad y aparece la segunda). */
// (lo que dura el viaje en ascensor de quien cambia de herramienta: se abre la puerta, entra, se cierra, el ascensor
// baja y vuelve a subir, se abre, sale y se cierra: `liftTrip` en draw.ts)
export const BEAM_MS = 5600;
/** Cuánto espera un robot (sin cupo o tu respuesta) antes de ir por un café, y cada cuánto puede volver a ir. */
export const COFFEE_AFTER_MS = 15000;
const COFFEE_EVERY_MS = 60000;
/** Cuánto le dura el café en la mano. */
const CUP_MS = 25000;

/**
 * El ascensor (antes, el teletransportador): por donde llegan las copias en paralelo y adonde va un robot a cambiar de
 * herramienta. Contra la pared de atrás, al lado de los racks. Es la plataforma donde se para el robot.
 */
export function portalOf(world: OfficeWorld): Pt {
  // (No depende de la sala, pero quien lo llama siempre la tiene: antes cambiaba con su tamaño)
  void world;
  return { x: 4, y: 1 };
}

/** Lo que tarda en abrir un cajón del archivador, sacar o guardar la carpeta y cerrarlo. */
export const FILE_MS = 1700;

/** El archivador (contra la pared izquierda): su caja en el piso y dónde se para quien lo usa (de espaldas, mirando a la pared). */
export function cabinetOf(world: OfficeWorld): { box: Box; spot: Pt } {
  const box = world.room.furniture.find((f) => f.kind === "mesa")?.box ?? { x: 0.25, y: 10.6, w: 0.62, h: 1.92 };
  return { box, spot: { x: box.x + box.w + 0.65, y: box.y + box.h * 0.3 } };
}

/** Dónde se hace el café: frente a la cafetera de la cocina (sin cocina, un rincón de la sala). */
export function coffeeOf(world: OfficeWorld): Pt {
  const s = world.kitchen?.spots.find((x) => x.kind === "cafe");
  return s ? { x: s.x, y: s.y } : { x: 0.8, y: Y0 + 0.6 };
}

/** Dónde se para el robot que va por café (si van dos, uno al lado del otro). */
function coffeeSpot(world: OfficeWorld, a: Actor): Pt {
  const m = coffeeOf(world);
  const i = world.actors.filter((x) => x !== a && x.coffeeAt !== undefined && world.t - x.coffeeAt < 8000).length;
  // (en la cocina, frente a la cafetera; si ya hay alguien, al lado)
  return world.kitchen ? { x: m.x + (i % 3) * 0.6, y: m.y + (i % 3 ? 0.5 : 0) } : { x: m.x + 0.2 + (i % 3) * 0.7, y: m.y + 1 };
}

/**
 * La herramienta cambió por una de respaldo: el robot va al teletransportador, se desvanece en un haz de luz y vuelve
 * a aparecer con la herramienta nueva (la plaquita ya gira en su puesto); después vuelve a su lugar. Si está ocupado
 * caminando o esperando cupo, solo gira la plaquita.
 */
function beamSwap(world: OfficeWorld, a: Actor, next: string): boolean {
  if (a.state === "sleep" || a.away || a.path.length || a.plan.length || a.state === "door") return false;
  go(a, { kind: "go", to: portalOf(world) }, { kind: "beam", ms: BEAM_MS }, { kind: "say", text: L`Volví con ${next}`, tone: "ok" }, { kind: "home" });
  return true;
}

/**
 * Cuánto se corre el aspecto de un rol (su modelo de robot y su color) por la herramienta que le puso la persona: 0 con
 * la que tenía al principio, y un número fijo para cada otra. Lo usan `looksOf` y `robotOf` (draw.ts).
 */
export function lookShift(world: OfficeWorld, role: string): number {
  const a = world.actors.find((x) => x.role === role);
  const tool = a?.lookTool;
  if (!a || !tool || tool === a.lookBase) return 0;
  let h = 0;
  for (const c of tool) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return 1 + (h % 4);
}

/**
 * Si un robot espera mucho (sin cupo o tu respuesta), va a buscar un café a la máquina y vuelve a esperar a su lugar,
 * con la taza en la mano un rato. Con la sesión detenida o frenada, no: todos se quedan quietos.
 */
function coffeeBreak(world: OfficeWorld, a: Actor) {
  // Solo quien espera que se renueve el cupo. Quien te hizo una consulta **no se mueve de la sala de reuniones** hasta
  // que le llega la respuesta: antes bajaba por un café y Vos quedaba hablándole a una silla vacía
  const waiting = a.state === "sleep";
  if (!waiting) {
    a.waitSince = null;
    return;
  }
  a.waitSince ??= world.t;
  if (world.status !== "running" && world.status !== "waiting_approval") return;
  if (world.t - a.waitSince < COFFEE_AFTER_MS || world.t - (a.coffeeAt ?? -Infinity) < COFFEE_EVERY_MS) return;
  a.coffeeAt = world.t;
  go(a, { kind: "say", text: L`Mientras se renueva, un café`, tone: "info" }, { kind: "go", to: coffeeSpot(world, a) }, { kind: "wait", ms: 2400 }, { kind: "cup" }, { kind: "home" });
}

/** Avanza la animación `dt` ms: caminar, esperas, globitos, papelitos del festejo y ganas de un café. */
export function tick(world: OfficeWorld, dt: number, rand: () => number = Math.random) {
  const step = Math.min(dt, 100);
  world.t += step;
  // Las consultas y devoluciones resueltas se van después de su destello verde; las ondas, al apagarse
  if (world.links?.some((l) => l.done !== null && world.t - l.done >= LINK_DONE_MS)) world.links = world.links.filter((l) => l.done === null || world.t - l.done < LINK_DONE_MS);
  if (world.ripples) for (const k of Object.keys(world.ripples)) if (world.t - world.ripples[Number(k)].start > RIPPLE_MS) delete world.ripples[Number(k)];
  for (const a of world.actors) {
    if (a.bubble && a.bubble.until <= world.t) a.bubble = null;
    // Una copia que se desvanece: después de un momento deja de estar (su puesto queda apagado)
    if (a.fade !== null && world.t - a.fade > FADE_MS) {
      a.fade = null;
      // (mientras se desvanecía le llegó una consulta o una devolución: se queda)
      if (!inPendingLink(world, a)) {
        a.away = true;
        a.carrying = null;
        Object.assign(a, world.desks[a.desk].seat);
      }
    }
    if (a.away) continue;
    // Mientras se teletransporta no camina (al llegar por el teletransportador, primero se materializa)
    if (a.beam != null && world.t - a.beam < BEAM_MS && a.wait <= 0) continue;
    if (a.wait > 0) {
      a.wait -= step;
      continue;
    }
    // Los pasos que no caminan se hacen todos juntos, hasta el próximo que camina o espera
    while (!a.path.length && a.plan.length && a.wait <= 0) {
      const p = a.plan.shift()!;
      if (p.kind === "go") a.path = route(world, a, p.to);
      else if (p.kind === "home") a.path = route(world, a, backTo(world, a));
      else if (p.kind === "wait") a.wait = p.ms;
      else if (p.kind === "give") {
        const b = world.actors.find((x) => x.key === p.to);
        const back = a.carryKind === "back";
        a.carrying = null;
        if (b) say(world, b, back ? L`Recibí la devolución de ${p.task ?? L`la tarea`}` : L`Recibí ${p.task ?? L`el trabajo`}`, back ? "warn" : "info", 2500);
      } else if (p.kind === "card") {
        // Recién ahora la tarjeta se mueve a su columna (con su brillo); si quedó hecha o trabada, Vos la viene a leer
        delete world.held[p.task];
        const now = world.tasks[p.task] ?? "pending";
        if (now === "done" || now === "blocked") cardSettled(world, p.task, now);
        else glowCard(world, p.task, now);
      } else if (p.kind === "pick") {
        a.carrying = p.task;
        a.carryKind = p.carry;
      } else if (p.kind === "drop") a.carrying = null;
      else if (p.kind === "say") say(world, a, p.text, p.tone, 2500);
      else if (p.kind === "beam") {
        a.beam = world.t;
        a.wait = p.ms;
        // En el haz se va uno y vuelve el otro: el aspecto nuevo (toda copia del rol, para que sigan iguales)
        if (a.lookNext) {
          for (const x of world.actors) if (x.role === a.role) x.lookTool = a.lookNext;
          a.lookNext = null;
        }
      } else if (p.kind === "cup") a.cup = world.t + CUP_MS;
      else if (p.kind === "file") {
        world.cabinet = { by: a.key, since: world.t, until: world.t + p.ms };
        a.wait = p.ms;
      }
      else if (p.kind === "vanish") {
        // Solo si sigue sin nada que hacer (mientras esperaba pudo tocarle otra tarea)
        // (ni si tiene una consulta o una devolución pendiente, de su lado o del otro: se queda en su puesto)
        if (a.state === "idle" && !a.chatting && !inPendingLink(world, a)) a.fade = world.t;
      } else runShared(world, p, a.key);
    }
    // (le tocó trabajar mientras leía o iba a leer: deja el libro, no se lo lleva al puesto)
    if (a.book && a.state !== "idle") {
      a.book = false;
      a.bookFrom = undefined;
      // (y el sillón de lectura queda libre: sin libro no vuelve a sentarse ahí)
      const k = world.kitchen;
      if (k && k.spots[k.at[a.key]]?.kind === "lectura") delete k.at[a.key];
    }
    if (a.path.length) {
      const target = a.path[0];
      const dx = target.x - a.x;
      const dy = target.y - a.y;
      const dist = Math.hypot(dx, dy);
      const move = SPEED * step;
      if (dist <= move) {
        a.x = target.x;
        a.y = target.y;
        a.path.shift();
      } else {
        a.x += (dx / dist) * move;
        a.y += (dy / dist) * move;
      }
      // Hacia el fondo (arriba en la pantalla) se lo ve de espaldas
      a.facing = dx + dy < -0.001 ? "back" : "front";
      a.walkPhase += step;
    } else if (!a.plan.length) {
      // Llegó por el teletransportador y nadie lo mandó a ningún lado: va a su lugar
      if (a.arrive) {
        a.arrive = false;
        a.path = route(world, a, homePoint(world, a));
        continue;
      }
      coffeeBreak(world, a);
      if (a.plan.length) continue;
      // Trabajando, pero no está en su lugar (por ejemplo, le tocó un paso mientras iba a descansar a su base de carga,
      // y ese viaje no vuelve al puesto): vuelve. Con la sesión detenida o frenada no: todos quedan donde están
      if (a.state === "work" && (world.status === "running" || world.status === "waiting_approval" || world.status === "starting")) {
        const h = homePoint(world, a);
        if (Math.hypot(a.x - h.x, a.y - h.y) > 0.05) {
          a.path = route(world, a, h);
          continue;
        }
      }
      if (kitchenTick(world, a)) continue;
      const seat = world.desks[a.desk].seat;
      const seated = a.x === seat.x && a.y === seat.y;
      a.facing = a.state === "work" && seated ? "back" : "front";
      // Sin trabajo un rato: se va a cargar a su base (y vuelve cuando le toca). Con la sesión detenida o frenada, no:
      // todos se quedan quietos donde están, y al retomarla siguen desde ahí
      // (Sentado con `idleSince` infinito: iba a descansar, pero otro movimiento o la puesta al día de una sesión que
      // se abre a la mitad lo dejó en el puesto. Sin esto se quedaba ahí para siempre, quieto como si trabajara)
      const restless = a.idleSince === Number.POSITIVE_INFINITY || world.t - a.idleSince > 9000;
      // Con una consulta sin responder o una devolución sin corregir (de su lado o del otro) se queda en su puesto: no
      // se va a descansar hasta que se resuelva. Antes solo se quedaba quien preguntaba, y el otro puesto quedaba vacío
      // con el hilo llegando, como si nadie fuera a contestar
      if (inPendingLink(world, a) && !a.room && !a.meeting) {
        const h = homePoint(world, a);
        if (a.state !== "door" && !a.away && Math.hypot(a.x - h.x, a.y - h.y) > 0.05) a.path = route(world, a, h);
        continue;
      }
      if (a.state === "idle" && seated && restless && (world.status === "running" || world.status === "waiting_approval")) {
        // Lo que tenía en las manos queda en su puesto: a descansar va con las manos libres (antes cruzaba la oficina y
        // se quedaba en la cocina con la carpeta flotando al lado)
        a.carrying = null;
        go(a, { kind: "go", to: chargerOf(world, a) });
        a.idleSince = Number.POSITIVE_INFINITY;
      }
    }
  }
  // El dron llega con su cubo: el que lo recibe avisa
  const d = world.drone;
  if (d && world.t - d.start >= d.ms) {
    const b = d.give ? world.actors.find((x) => x.key === d.give) : null;
    if (b) say(world, b, d.text, d.carry === "back" ? "warn" : "info", 4000);
    world.drone = null;
  }
  // Las cápsulas de los tubos: al llegar, quien la recibe avisa; el tubo se apaga un momento después
  if (world.tubes?.length) {
    for (const c of world.tubes) {
      if (c.arrived || world.t - c.start < c.ms) continue;
      c.arrived = true;
      const b = world.actors.find((x) => x.key === c.key);
      if (b) say(world, b, c.text, c.carry === "back" ? "warn" : "info", 2500);
    }
    world.tubes = world.tubes.filter((c) => world.t - c.start < c.ms + TUBE_FADE_MS);
  }
  tickBoss(world, step, rand);
  tickVisit(world, step);
  tickCleaner(world, step);
  if (world.lap !== null && world.t - world.lap > LAP_MS) world.lap = null;
  if (world.flight && world.t - world.flight.start > FLIGHT_MS) world.flight = null;
  if (world.delivered && world.delivered.until <= world.t) world.delivered = null;
  if (world.boardNote && world.boardNote.until <= world.t) world.boardNote = null;
  // Lo vencido: tarjetas que ningún robot llegó a mover, brillos y carteles de los puestos
  for (const [id, h] of Object.entries(world.held)) if (h.until <= world.t) delete world.held[id];
  for (const [id, g] of Object.entries(world.glow)) if (g.until <= world.t) delete world.glow[id];
  for (const [k, n] of Object.entries(world.deskNote)) if (n.until <= world.t) delete world.deskNote[Number(k)];
  if (world.rack.until <= world.t) world.rack = { state: "quiet", until: Number.POSITIVE_INFINITY };
  if (world.gauge.until <= world.t) world.gauge = { level: 0.3, alert: null, until: Number.POSITIVE_INFINITY };
  // Papelitos mientras festejan, frente al pizarrón (pocos: la pantalla tiene que seguir siendo liviana)
  if (world.status === "done" && world.fx.length < 60 && rand() < step / 60) {
    const b = world.room.board;
    world.fx.push({
      x: b.x - 5 + rand() * 10,
      y: 1 + rand() * 3,
      z: 2.5,
      vx: (rand() - 0.5) * 0.002,
      vy: (rand() - 0.5) * 0.002,
      vz: 0.003 + rand() * 0.002,
      life: 2200,
      color: CONFETTI[Math.floor(rand() * CONFETTI.length)],
    });
  }
  for (const p of world.fx) {
    p.x += p.vx * step;
    p.y += p.vy * step;
    p.z = Math.max(0, p.z + p.vz * step);
    p.vz -= 0.000006 * step;
    p.life -= step;
  }
  world.fx = world.fx.filter((p) => p.life > 0);
}

// ── Para la pantalla ─────────────────────────────────────────────────────────────────────────────────────────────

/** Lo que se tocó en la oficina (lo calcula `draw.ts`, que sabe dónde quedó cada cosa en la pantalla). */
export type Hit =
  /** Un robot: se abre su ficha. */
  | { kind: "actor"; key: string }
  /** El puesto (la «PC») de un agente, `key` es el agente: se abre su consola, unida al puesto. */
  | { kind: "desk"; key: string }
  | { kind: "door" }
  /** El pizarrón de la pared, o el tablero de una zona (en la pared, equipos grandes). */
  | { kind: "board"; zone?: string }
  | { kind: "rack" }
  /** Una pantalla de observabilidad de la pared. */
  | { kind: "stats"; panel: "consumo" | "tareas" | "calidad" }
  /** La mesa holográfica: el informe final (si ya está) o lo que hay sobre ella. */
  | { kind: "table" }
  /** Vos (la persona), cuando está en la oficina. */
  | { kind: "boss" };

/** Cuántas tareas hay en cada columna del pizarrón. */
export function boardCounts(world: OfficeWorld) {
  const c = { pending: 0, running: 0, done: 0, blocked: 0 };
  for (const s of Object.values(world.tasks)) {
    if (s === "done") c.done++;
    else if (s === "running") c.running++;
    else if (s === "blocked") c.blocked++;
    else c.pending++;
  }
  return c;
}

/** Lo que muestra el tablero de una zona (en la pared): sus tareas en las cuatro columnas del pizarrón. */
export type ZoneBoard = { pending: number; running: number; done: number; blocked: number };

/**
 * Las tareas de cada zona (equipos grandes; con un equipo chico, `null` y queda el pizarrón de siempre), cada una en
 * la columna en que la ve esa zona. Solo para mostrar: no cambia a quién le toca nada. Por cada tarea que ya se ve en
 * el pizarrón (`shownStatus`):
 * - la zona que la tiene ahora la ve en su columna: la del robot que la está trabajando (en curso, aunque antes se
 *   haya trabado); si nadie, la de su responsable si está trabada, o la del robot con su cubo, o la de su rol;
 * - las zonas que ya hicieron su parte la ven como hecha (el dev la hizo y ahora la prueba el tester); si volvió atrás
 *   (el tester se la devolvió al dev), las que vienen después todavía no; terminada, es hecha para todas.
 * Las que todavía no tienen rol no son de ninguna zona: esas quedan solo en el pizarrón grande. Lo usan el tablero de
 * cada zona (`zoneBoards`) y su tablero al tocarlo. Con `real`, el estado de verdad de cada tarea (lo que usa la ventana
 * del pizarrón) en vez del que se ve dibujado (que espera a que el robot llegue al pizarrón).
 */
export function zoneTasks(world: OfficeWorld, real = false): Map<string, Record<string, (typeof COLUMNS)[number]>> | null {
  const zones = world.room.zones;
  if (!zones?.length) return null;
  const out = new Map<string, Record<string, (typeof COLUMNS)[number]>>(zones.map((z) => [z.key, {}]));
  const keyOf = (role: string | null | undefined) => (role ? zoneKeyOf(world.stages, role) : null);
  for (const id of Object.keys(world.tasks)) {
    const shown = real ? (world.tasks[id] ?? "pending") : shownStatus(world, id);
    if (shown === "hidden") continue;
    const info = world.taskInfo[id];
    // Quién la tiene ahora: el robot que la está trabajando (el cubo puede haber quedado en otro: la devolvieron o la
    // retomó otro rol); si nadie, el del cubo; si nadie lo tiene, su rol
    const working = world.actors.find((a) => !a.away && a.state === "work" && a.task === id);
    const holder = info?.holder ? world.actors.find((a) => a.key === info.holder) : null;
    // Trabada y sin nadie trabajándola: en la zona de su responsable (el rol de la tarea), no en la del último que la
    // tocó (si la verificación del capítulo falla, se trabó el capítulo del redactor, no el corrector)
    const blockedHere = !working && columnOf(shown) === "blocked" && info?.role ? info.role : null;
    const now = shown === "done" ? null : keyOf(working?.role ?? blockedHere ?? holder?.role ?? info?.role);
    // Si alguien la está trabajando está en curso, aunque antes se haya trabado
    if (now && out.has(now)) out.get(now)![id] = working ? "running" : columnOf(shown);
    // Las zonas que ya hicieron su parte (en el orden en que trabajaron) la cuentan como hecha; si volvió atrás (el
    // corrector se la devolvió al redactor), las que vienen después todavía no: la van a ver de nuevo
    const order = [...new Set((info?.workers ?? []).map(keyOf))].filter((k): k is string => Boolean(k));
    const at = now ? order.indexOf(now) : -1;
    order.forEach((k, i) => {
      if (k !== now && out.has(k) && (at === -1 || i < at)) out.get(k)![id] = "done";
    });
  }
  return out;
}

/** Cuántas tareas ve cada zona en cada columna (su tablero de la pared); `null` sin zonas. */
export function zoneBoards(world: OfficeWorld): Map<string, ZoneBoard> | null {
  const tasks = zoneTasks(world);
  if (!tasks) return null;
  const boards = new Map<string, ZoneBoard>();
  for (const [key, cols] of tasks) {
    const b = { pending: 0, running: 0, done: 0, blocked: 0 };
    for (const c of Object.values(cols)) b[c]++;
    boards.set(key, b);
  }
  return boards;
}

/** Retraso entre dos eventos al repetir una sesión: respeta el ritmo real, pero comprimido y con topes. */
export function replayDelay(prevAt: string | undefined, at: string | undefined, type: string, speed = 1): number {
  const gap = prevAt && at ? Date.parse(at) - Date.parse(prevAt) : 0;
  const base = type === "activity" ? Math.min(Math.max(gap / 60, 60), 400) : Math.min(Math.max(gap / 40, 250), 2200);
  return Number.isFinite(base) ? base / speed : 250 / speed;
}

// ── El idioma del juego ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * El idioma del juego. Lo que el juego le dice a la persona con sus propias palabras (los globos de los robots, el
 * diario, el pizarrón, las pantallas de la pared, los avisos de la cámara) se escribe en castellano, que es la
 * referencia, marcado con «L»:
 *
 *     say(world, a, L`Me pongo con ${task}`)
 *
 * y, si la app está en inglés (`setGameLang("en")`), sale traducido con `EN`. La clave de cada texto es la plantilla
 * con «{}» en el lugar de cada valor («Me pongo con {}»); la traducción pone los valores en el mismo orden, o en otro
 * con «{1}», «{2}»… Lo que no tiene traducción sale en castellano (y la prueba `test/lang.test.mjs` lo avisa).
 *
 * Es propio del juego (sin React ni nada del panel) porque el juego se copia tal cual al celular: el panel le pasa su
 * idioma (`use-office.ts`), y los textos de las ventanas de alrededor siguen con `tr()` del panel. Va en este archivo,
 * y no en uno aparte, porque el motor no importa nada (así se prueba suelto con `node --test`).
 *
 * Los textos que ya quedaron guardados en el mundo (un globo, una línea del diario) no cambian al cambiar el idioma:
 * se traducen al escribirse.
 */
export type GameLang = "es" | "en";

let lang: GameLang = "es";

/** El idioma de la app (`"en"` para inglés; cualquier otro, castellano). */
export function setGameLang(next: string | null | undefined) {
  lang = next === "en" ? "en" : "es";
}
export const gameLang = (): GameLang => lang;
/** Para las fechas y los números del juego. */
export const gameLocale = () => (lang === "en" ? "en-US" : "es-AR");

/** Arma el texto con sus valores: «{}» toma el siguiente; «{2}», el segundo. */
function fill(template: string, values: unknown[]): string {
  let next = 0;
  return template.replace(/\{(\d*)\}/g, (_m, n: string) => String(values[n ? Number(n) - 1 : next++] ?? ""));
}

/** Un texto del juego con sus valores, en el idioma de la app. Se usa como etiqueta: L`Terminó ${task}`. */
export function L(strings: TemplateStringsArray, ...values: unknown[]): string {
  const key = strings.join("{}");
  const en = lang === "en" ? EN[key] : undefined;
  return fill(en ?? key, values);
}

/** Un texto fijo que llega en una variable (el nombre de una columna, el título de una pantalla). */
export function tl(text: string): string {
  return lang === "en" ? (EN[text] ?? text) : text;
}

/** Las claves que tienen traducción (para la prueba). */
export const gameTexts = (): string[] => Object.keys(EN);

/** Castellano → inglés. Los espacios del principio de algunas claves son a propósito: son pedazos de una frase. */
const EN: Record<string, string> = {
  // ── Las zonas y las paredes ──
  "Planificación": "Planning",
  "Cierre y entrega": "Wrap-up and delivery",
  "avance por zona": "progress by zone",
  "Por hacer": "To do",
  "En curso": "In progress",
  "Hechas": "Done",
  "Trabadas": "Blocked",
  "Hecha": "Done",
  "Trabada": "Blocked",
  "{}% hechas": "{}% done",
  "sin tareas": "no tasks",
  consumo: "usage",
  tareas: "tasks",
  calidad: "quality",
  pruebas: "tests",
  errores: "errors",
  retrabajo: "rework",
  "Informe final · tocá para leer": "Final report · tap to read",
  "Espera tu aprobación": "Waiting for your approval",
  "Le pediste a {}: {}": "You asked {}: {}",
  "{} te respondió: {}": "{} answered you: {}",
  "¡Gracias! Seguimos con esto": "Thanks! We'll carry on with this",
  "¡Hola! Te hablo desde {}": "Hi! Calling you from {}",
  "Necesitamos algo de ustedes": "We need something from you",
  "Dale, lo vemos con el equipo": "Sure, we'll look at it with the team",
  "Lo vemos y te avisamos": "We'll look into it and let you know",
  "Quedo atento": "I'll keep an eye out",
  "{} llama": "{} is calling",
  "Llamando a {}…": "Calling {}…",
  "Llamada terminada": "Call ended",
  "EN VIVO": "LIVE",
  "Les dejo el pedido: me avisan cuando lo tengan": "I'll leave the request with you: let me know when you have it",
  "Te lo mandamos apenas esté": "We'll send it as soon as it's ready",
  "Otra oficina": "Another office",
  "Corto. ¡Gracias!": "Hanging up. Thanks!",
  "¡Chau!": "Bye!",
  "No atienden: pruebo más tarde": "No answer: I'll try later",
  "Ahora no puedo atender": "I can't take it right now",
  "Dale, intento más tarde": "OK, I'll try later",
  "No pueden atender ahora: intentá más tarde": "They can't take it right now: try later",
  "Dale, pruebo más tarde": "OK, I'll try later on",
  "{} no pudo atender: intentá más tarde": "{} couldn't take the call: try later",
  // ── La cámara ──
  "{} espera tu aprobación": "{} is waiting for your approval",
  "{} te consulta": "{} is asking you",
  "{} se trabó": "{} got stuck",
  "{} lleva {}": "{} is carrying {}",
  "{} en el rack": "{} at the rack",
  // ── Lo que dicen los robots ──
  "Me pongo con {}": "On it: {}",
  "{} salteada": "{} skipped",
  "¡{} hecha!": "{} done!",
  "Trabada: {}": "Blocked: {}",
  "{} quedó trabada": "{} got blocked",
  "¡Aprobado!": "Approved!",
  "Pediste cambios: voy con eso": "You asked for changes: on it",
  "Junto lo de la sesión": "Gathering the session's work",
  "Lo tomo yo (respaldo)": "I'll take it (backup)",
  "A la mesa: planifico": "To the table: planning",
  "Manos a la obra": "Let's get to work",
  "¡Listo!": "Done!",
  "No pude…": "I couldn't…",
  "Pregunta para {}": "Question for {}",
  "Dejame ver…": "Let me see…",
  "qué hace falta": "what is needed",
  "Decido: {}": "My call: {}",
  Respondo: "Answering",
  "Tengo una consulta para vos": "I have a question for you",
  "¡Gracias!": "Thanks!",
  "✓ Pasó": "✓ Passed",
  "Falló": "Failed",
  "Espero que se renueve el plan": "Waiting for the plan to renew",
  "Uy, salida enorme": "Whoa, huge output",
  "Esto consume mucho": "This uses a lot",
  "Se juntaron las dos versiones": "Both versions were merged",
  "Resuelto solo": "Solved on its own",
  "Nota: {}": "Note: {}",
  "una indicación": "a hint",
  "Tomaste el control": "You took control",
  "Sigo yo": "I'll carry on",
  "Armo la entrega": "Putting the delivery together",
  "¡Entregado!": "Delivered!",
  "La entrega no aplica{}": "The delivery does not apply{}",
  "Me piden que lo revise": "I'm asked to review it",
  "No había nada que hacer": "There was nothing to do",
  "Armo las tareas": "Setting up the tasks",
  "Estoy con {}: termino y te atiendo": "I'm on {}: I'll finish and get to you",
  "Estoy ocupado: termino y te atiendo": "I'm busy: I'll finish and get to you",
  "Voy con tu pedido": "On your request",
  "Listo: va la respuesta para {}": "Done: the answer for {} is on its way",
  "Vengo a pedirles algo": "I came to ask you for something",
  "¡Hola! Vengo de {}": "Hi! I'm from {}",
  "Buena pregunta. Lo vemos con el equipo": "Good question. Let's look at it with the team",
  "Lo reviso y te digo": "I'll check and tell you",
  "Lo necesitamos para seguir": "We need it to keep going",
  "Ya te lo preparamos": "We'll get it ready for you",
  "Acá va: {}": "Here it is: {}",
  "Acá va la respuesta": "Here is the answer",
  "¡Gracias! Se lo llevo a mi equipo": "Thanks! I'll take it to my team",
  "{} vino a pedir: {}": "{} came to ask: {}",
  "Se le respondió a {}: {}": "{} got its answer: {}",
  "¡Te respondí!": "I answered you!",
  "Te paso lo mío": "Here's my part",
  "Te paso {}": "Handing you {}",
  "Te devuelvo {}": "Sending {} back to you",
  "La entrega volvió con cambios": "The delivery came back with changes",
  "Devolución de {}": "Sent back by {}",
  "la verificación": "the verification",
  "La verificación": "The verification",
  "Volví con {}": "Back with {}",
  "Mientras se renueva, un café": "A coffee while it renews",
  "Recibí la devolución de {}": "Got {} sent back",
  "Recibí {}": "Got {}",
  "Vuelta {}": "Round {}",
  "{}: ¿quiénes intervienen?": "{}: who takes part?",
  "Entregado: {}": "Delivered: {}",
  "Llegó {}": "{} arrived",
  "Rama con {} conflicto(s)": "Branch with {} conflict(s)",
  "la rama": "the branch",
  // ── Las herramientas ──
  "Cambio de turno: {} → {}": "Shift change: {} → {}",
  "Sin {}": "No {}",
  herramienta: "tool",
  "Sin cupo en {}: sigo con {}": "{} out of quota: carrying on with {}",
  "Sin cupo en {}": "{} out of quota",
  "{} falló: sigo con {}": "{} failed: carrying on with {}",
  "{} falló: reintento": "{} failed: retrying",
  "{} sin sesión: sigo con {}": "{} not signed in: carrying on with {}",
  "{} sin sesión iniciada": "{} not signed in",
  "{} se colgó: sigo con {}": "{} hung: carrying on with {}",
  "{} se colgó": "{} hung",
  "{} tarda mucho: sigo con {}": "{} is too slow: carrying on with {}",
  "{} tarda mucho": "{} is too slow",
  "{} abría consolas: sigo con {}": "{} kept opening consoles: carrying on with {}",
  "{} abría consolas": "{} kept opening consoles",
  "Lo resuelve {}": "{} will solve it",
  "una más capaz": "a more capable one",
  "Rescate: sigo con {}": "Rescue: carrying on with {}",
  otra: "another one",
  "otra herramienta": "another tool",
  "La herramienta": "The tool",
  "su herramienta": "its tool",
  " (respaldo)": " (backup)",
  // ── Lo que hace cada uno (su ficha y su terminal) ──
  "Trabaja en {}": "Working on {}",
  Trabaja: "Working",
  Paso: "Step",
  Cierre: "Wrap-up",
  "un paso": "a step",
  "su paso": "its step",
  "Terminó {}": "Finished {}",
  "No pudo: {}": "Could not: {}",
  "Paso cortado": "Step cut short",
  "Responde tu chat": "Answering your chat",
  "Respondió tu chat": "Answered your chat",
  "lo hecho": "the work done",
  "tus cambios": "your changes",
  // ── El diario ──
  "Arrancó la sesión: {}": "The session started: {}",
  "Se cargaron las revisiones pendientes de los pull requests": "The pending pull request reviews were loaded",
  "{} empezó {} con {}{}": "{} started {} with {}{}",
  "{} terminó {}": "{} finished {}",
  "{} no pudo con {}": "{} could not finish {}",
  Alguien: "Someone",
  "el trabajo": "the work",
  "la tarea": "the task",
  "{} le devuelve {} a {}{}": "{} sends {} back to {}{}",
  "Arbitraje: {} decide{}": "Arbitration: {} decides{}",
  "{} le pregunta a {}{}": "{} asks {}{}",
  " a {}": " to {}",
  "{} responde{}{}": "{} answers{}{}",
  "otro rol": "another role",
  "{} sigue con la respuesta de {}": "{} carries on with {}'s answer",
  "{} te hizo una consulta: {}": "{} asked you: {}",
  "otra oficina": "another office",
  "Pedido a {}": "Asked {}",
  "Se lo pido a {}": "I'll ask {}",
  "Le pediste a {} lo que necesita {}: {}": "You asked {} for what {} needs: {}",
  "Espera a {} ({})": "Waiting for {} ({})",
  "Espera a {}": "Waiting for {}",
  "{} todavía no lo tiene{}. {} sigue esperando": "{} does not have it yet{}. {} keeps waiting",
  ": lo entrega {}": ": {} will deliver it",
  "El equipo": "The team",
  "Llegó de {}": "Came from {}",
  "{} entregó lo que necesitaba {}{}: {}": "{} delivered what {} needed{}: {}",
  " (al terminar {})": " (when {} finished)",
  " de {}": " from {}",
  "Respondiste la consulta{}{}": "You answered the question{}{}",
  "Espera tu aprobación: {}": "Waiting for your approval: {}",
  Aprobaste: "You approved",
  "Pediste cambios{}": "You asked for changes{}",
  " final": " (final)",
  "Corre la verificación{}": "Running the verification{}",
  "La verificación pasó": "The verification passed",
  "La verificación falló": "The verification failed",
  "{} espera que se renueve el plan{}": "{} is waiting for the plan to renew{}",
  "Consumo muy alto": "Very high usage",
  "{}: se integra con el resto": "{}: being merged with the rest",
  "Se juntaron las dos versiones: no hace falta volver a revisar": "Both versions were merged: no need to review again",
  "Conflictos de archivos generados: resueltos solos": "Conflicts in generated files: solved on their own",
  "Había archivos sin guardar: se guardaron y siguió": "There were unsaved files: they were saved and it carried on",
  "La integración": "The merge",
  "una rama": "a branch",
  " con {} conflicto(s) para resolver": " with {} conflict(s) to solve",
  "{}: se integró {}{}": "{}: merged {}{}",
  "El cierre": "The wrap-up",
  "{} arranca el cierre ({})": "{} starts the wrap-up ({})",
  "{} ahora usa {}{}": "{} now uses {}{}",
  "el equipo": "the team",
  "Le diste una indicación a {}{}": "You gave {} a hint{}",
  "Tomaste el control de {}": "You took control of {}",
  "Le devolviste el control a {}": "You handed control back to {}",
  "Entrega: {}": "Delivery: {}",
  "la sesión": "the session",
  "La entrega de {} no aplica{}": "{}'s delivery does not apply{}",
  "El pedido": "The request",
  "el pedido": "the request",
  Pedido: "Request",
  "Se decide quiénes intervienen en {}": "Deciding who takes part in {}",
  "{}: recorrido completo del equipo": "{}: the team's full route",
  "El informe final está listo (tocá la mesa para leerlo)": "The final report is ready (tap the table to read it)",
  "¡La sesión terminó!": "The session finished!",
  "La sesión se frenó con un error": "The session stopped with an error",
  "La sesión se detuvo": "The session was stopped",
  "La sesión quedó trabada": "The session got blocked",
  "La sesión espera tu aprobación": "The session is waiting for your approval",
  "La sesión siguió": "The session carried on",
  "{} se salteó": "{} was skipped",
  "{} quedó trabada: {}": "{} got blocked: {}",
  "{} pasó a «{}»": "{} moved to «{}»",
};
