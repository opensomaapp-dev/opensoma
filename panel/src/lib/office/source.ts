/**
 * De dónde sale lo que pasa en la oficina, sin React: lee la sesión (o arma la demo) y le va aplicando los eventos al
 * mundo con su ritmo. La usan la pantalla del panel (`use-office.ts`) y la del celular (que lee por el puente), cada
 * una con su forma de leer la sesión (`RunReader`).
 *
 * - `vivo`: una sesión como está ahora y lo que vaya pasando (lee cada 2 s lo nuevo).
 * - `repetir`: una sesión desde el principio, con su ritmo comprimido (para mostrarla o entender qué pasó).
 * - `demo`: la sesión inventada de `demo.ts` (con `big`, la del equipo grande).
 *
 * Solo lee: la misma lectura que usa la pantalla de la sesión (`GET /api/runs/<id>?since=N`). Nunca llama a nada que
 * cambie una sesión, así que la oficina no puede romper ni frenar el trabajo del equipo.
 */
import { applyEvent, createWorld, replayDelay, settle, syncRun, type OfficeEvent, type OfficeRunInput, type OfficeWorld } from "./engine";
import { demoBigRun, demoRun } from "./demo";

export type OfficeSource = ({ kind: "vivo"; runId: string } | { kind: "repetir"; runId: string; speed: number } | { kind: "demo"; speed: number; /** La demo con un equipo grande (`demoBigRun`). */ big?: boolean }) & {
  /** Cambiarlo vuelve a empezar (ej. «Ver de nuevo»). */
  round?: number;
};

/** Lo que devuelve `GET /api/runs/<id>?since=N` (solo lo que se usa). */
export type RunRead = {
  state: {
    id: string;
    order?: string;
    status?: string;
    tasks?: OfficeRunInput["tasks"];
    /** Las tareas del cierre (documentación, publicar…): van en el mismo pizarrón, como en la sesión. */
    closeTaskInfo?: OfficeRunInput["tasks"];
    gate?: OfficeRunInput["gate"];
    /** Consultas a la persona sin respuesta, según el servidor */
    pendingQuestions?: number;
    teamSnapshot?: { roles?: { id: string; tool?: string | null; model?: string | null }[]; runLevel?: string[]; close?: string[]; publish?: string[] };
    roleOverrides?: Record<string, { tool: string; model: string | null }>;
  } | null;
  events: OfficeEvent[];
  next: number;
  stale?: boolean;
  /** No llegó a arrancar: el error del CLI. */
  startFailed?: string | null;
};

/** Lee la sesión desde el evento `since` (el panel con `fetch`; el celular, por el puente). */
export type RunReader = (runId: string, since: number, signal: AbortSignal) => Promise<RunRead>;

/** Cómo va la oficina: el mundo (o el error al leer la sesión) y si la repetición o la demo ya terminaron. */
export type OfficeUpdate = { world: OfficeWorld | null; error: string | null; finished: boolean; waiting?: boolean };

const POLL_MS = 2000;
/** En vivo, si llegan muchos eventos juntos, los más viejos se aplican sin animar (que no se atrase la oficina). */
const MAX_QUEUE = 12;
/**
 * Al abrir en vivo una sesión **recién lanzada** (empezó hace menos de esto), lo que pasó se anima en vez de aplicarse
 * de una: ves a Vos entrar con la orden, la planificación, etc., en vez de encontrarlo ya hecho.
 */
const RECENT_MS = 60_000;
/**
 * Al abrir en vivo una sesión que ya venía corriendo, solo se anima lo de los últimos segundos: si se repitiera el
 * último minuto, la oficina arrancaría mirando el pasado (se nota al mirar la de otra PC, o la misma en el celular).
 */
const JUST_NOW_MS = 8_000;

/**
 * En vivo, cuánto se espera antes de animar el próximo evento según cuántos hay en espera: con pocos, su ritmo de
 * siempre (se ve cada cosa); si se juntan, más rápido, para que la oficina muestre lo que pasa **ahora** y no lo de
 * hace unos segundos. (Con una espera fija, cada tanda de eventos dejaba la oficina un poco más atrasada.)
 */
export function liveDelay(delay: number, waiting: number): number {
  return waiting <= 2 ? delay : waiting <= 5 ? Math.min(delay, 140) : Math.min(delay, 45);
}

function toInput(read: RunRead, fresh: boolean): OfficeRunInput | null {
  const s = read.state;
  if (!s) return null;
  const roles = (s.teamSnapshot?.roles ?? []).map((r) => ({ id: r.id, tool: s.roleOverrides?.[r.id]?.tool ?? r.tool ?? null, model: s.roleOverrides?.[r.id]?.model ?? r.model ?? null }));
  // Quiénes planifican, cierran y entregan (para la mesa, el cierre y la ventana)
  const snap = s.teamSnapshot;
  const stages = { plan: snap?.runLevel ?? [], close: snap?.close ?? [], publish: snap?.publish ?? [] };
  // Al repetir, la sesión arranca vacía: el pizarrón y la puerta se van armando con los eventos
  if (fresh) return { id: s.id, order: s.order, status: "running", roles, tasks: {}, gate: null, stages };
  const status = read.stale && s.status === "running" ? "stopped" : s.status;
  // El pizarrón tiene todas las tareas de la sesión: las del equipo y las del cierre (como el tablero de Sesiones)
  const tasks = s.tasks || s.closeTaskInfo ? { ...(s.tasks ?? {}), ...(s.closeTaskInfo ?? {}) } : undefined;
  return { id: s.id, order: s.order, status, roles, tasks, gate: s.gate ?? null, stages, pendingQuestions: s.pendingQuestions };
}

/**
 * Cómo quedó la oficina de cada sesión al salir de la pantalla, para volver y encontrarla igual (cada robot donde
 * estaba, con lo que llevaba). En memoria y, para que sobreviva a recargar la página (o a que el celular cierre el
 * WebView de la escena), también en el `localStorage`. Vence a las 6 h; `order` evita confundir sesiones de dos
 * proyectos con el mismo id.
 */
type Saved = { v: number; world: OfficeWorld; next: number; order: string; savedAt: number };
const SAVED_V = 1;
const SAVED_MS = 6 * 3600_000;
const SAVE_EVERY_MS = 3000;
const memory = new Map<string, Saved>();
const storeKey = (runId: string) => `opensoma.oficina.${runId}`;

/** Olvida lo guardado (para las pruebas). */
export function forgetOffices() {
  memory.clear();
}

function saveOffice(runId: string, world: OfficeWorld, next: number, order: string) {
  const saved: Saved = { v: SAVED_V, world, next, order, savedAt: Date.now() };
  memory.set(runId, saved);
  try {
    globalThis.localStorage?.setItem(storeKey(runId), JSON.stringify(saved));
  } catch {
    // Sin lugar o sin localStorage (pruebas, modo privado): queda en memoria
  }
}

function loadOffice(runId: string): Saved | null {
  let saved = memory.get(runId) ?? null;
  if (!saved) {
    try {
      const raw = globalThis.localStorage?.getItem(storeKey(runId));
      saved = raw ? (JSON.parse(raw) as Saved) : null;
      // JSON no guarda Infinity (queda null): «no se va a cargar» vuelve a ser Infinity
      if (saved?.world?.actors) for (const a of saved.world.actors) a.idleSince ??= Number.POSITIVE_INFINITY;
    } catch {
      saved = null;
    }
  }
  if (!saved || saved.v !== SAVED_V || !Array.isArray(saved.world?.actors) || Date.now() - saved.savedAt > SAVED_MS) return null;
  return saved;
}

/**
 * Arranca la oficina de `source`: avisa con `onUpdate` cada vez que el mundo cambia (el mismo objeto, modificado).
 * Devuelve cómo frenarla (deja de leer y de aplicar eventos). `pollMs`: cada cuánto lee lo nuevo en vivo (el celular,
 * que lee por el puente, más espaciado).
 */
export function startOffice(source: OfficeSource, read: RunReader, onUpdate: (u: OfficeUpdate) => void, { pollMs = POLL_MS } = {}): () => void {
  const ctrl = new AbortController();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let stopped = false;
  const later = (fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.delete(id);
      if (!stopped) fn();
    }, ms);
    timers.add(id);
  };
  let world: OfficeWorld | null = null;
  let finished = false;
  // Cada item es un evento o, al final de un lote, el estado de la sesión (`sync`): el estado va DESPUÉS de los
  // eventos que lo produjeron, así primero se anima («la tarea pasó a En curso») y después se confirma. Al revés, el
  // pizarrón ya tenía el estado nuevo cuando llegaba el evento y no había nada que animar.
  const queue: { ev: OfficeEvent | null; delay: number; sync?: OfficeRunInput }[] = [];
  let pumping = false;
  let next = 0;
  const publish = () => {
    if (!stopped) onUpdate({ world, error: null, finished });
  };

  let onStop = () => {};
  /** Una lectura en vivo: sus eventos se animan y después se confirma el estado. */
  const onPoll = (r: RunRead) => {
    next = r.next;
    const fresh = toInput(r, false);
    // El pizarrón, del estado (después de animar los eventos del lote); la sesión (terminó, se frenó) la cuentan sus
    // eventos
    // …y cuántas consultas esperan respuesta, también del estado: los eventos no alcanzan (ver `readRun`)
    const sync = fresh ? { id: fresh.id, tasks: fresh.tasks, stages: fresh.stages, pendingQuestions: fresh.pendingQuestions } : undefined;
    // (También si todavía quedan eventos de antes por animar: el estado nuevo va detrás de ellos)
    const tail = queue[queue.length - 1];
    // Sin eventos nuevos y con la cola terminando en un estado: ese estado se cambia por el más nuevo (no se suma otro:
    // con lecturas seguidas la cola se llenaba de estados y parecía atrasada sin estarlo)
    if (!r.events.length && tail && !tail.ev) tail.sync = sync;
    else if (r.events.length || queue.length) enqueue([...r.events.map((ev) => ({ ev, delay: 300 })), { ev: null, delay: 0, sync }]);
    else if (sync && world) syncRun(world, sync);
    publish();
  };
  /** Cuántos eventos esperan su animación (los estados que van entre ellos no cuentan). */
  const waiting = () => queue.reduce((n, it) => n + (it.ev ? 1 : 0), 0);
  const pump = () => {
    if (!world) return;
    const item = queue.shift();
    if (!item) {
      pumping = false;
      if (source.kind !== "vivo") finished = true;
      publish();
      return;
    }
    if (item.ev) applyEvent(world, item.ev);
    if (item.sync) syncRun(world, item.sync);
    publish();
    const delay = queue[0]?.delay ?? 0;
    later(pump, source.kind === "vivo" ? liveDelay(delay, waiting()) : delay);
  };
  const enqueue = (items: { ev: OfficeEvent | null; delay: number; sync?: OfficeRunInput }[], trim = true) => {
    queue.push(...items);
    // Demasiados eventos en espera: los más viejos se aplican sin animar, hasta dejar `MAX_QUEUE` por animar
    while (trim && source.kind === "vivo" && world && waiting() > MAX_QUEUE) {
      const it = queue.shift()!;
      if (it.ev) applyEvent(world, it.ev, { instant: true });
      if (it.sync) syncRun(world, it.sync);
    }
    if (!pumping && queue.length) {
      pumping = true;
      later(pump, queue[0].delay);
    }
  };
  const timeline = (evs: OfficeEvent[], speed: number) => evs.map((ev, i) => ({ ev, delay: i ? replayDelay(evs[i - 1].at, ev.at, ev.type, speed) : 600 }));

  if (source.kind === "demo") {
    later(() => {
      const { run, events } = source.big ? demoBigRun() : demoRun();
      world = createWorld(run);
      publish();
      enqueue(timeline(events, source.speed));
    }, 0);
  } else {
    // La sesión recién lanzada puede no tener su estado escrito todavía (o se lee justo mientras se escribe): se
    // espera y se vuelve a leer, en vez de quedarse con un error
    const first = (): Promise<RunRead> =>
      read(source.runId, 0, ctrl.signal).then((r) => {
        if (r.state || stopped) return r;
        if (r.startFailed) throw new Error(`La sesión no pudo arrancar: ${r.startFailed}`);
        onUpdate({ world: null, error: null, finished: false, waiting: true });
        return new Promise<RunRead>((ok, fail) => later(() => first().then(ok, fail), Math.min(pollMs, 2000)));
      });
    // En vivo, si ya la estabas mirando: sigue como la dejaste (cada robot donde estaba) y lee solo lo que pasó
    // mientras tanto. Si la sesión leída no es la guardada (otro proyecto con el mismo id), se arma de cero.
    const saved = source.kind === "vivo" ? loadOffice(source.runId) : null;
    let order = saved?.order ?? "";
    if (source.kind === "vivo") {
      // Lo que todavía no se animó no cuenta como leído: al volver se vuelve a leer (y se anima)
      const read_ = () => next - queue.filter((it) => it.ev).length;
      const keep = () => {
        if (world && !stopped) saveOffice(source.runId, world, read_(), order);
        if (!stopped) later(keep, SAVE_EVERY_MS);
      };
      later(keep, SAVE_EVERY_MS);
      onStop = () => {
        if (world) saveOffice(source.runId, world, read_(), order);
      };
    }
    const resume = (s: Saved) =>
      read(source.runId, s.next, ctrl.signal).then((r) => {
        if (stopped) return true;
        if (!r.state || (r.state.order ?? "") !== s.order || r.next < s.next) return false;
        world = s.world;
        next = r.next;
        const fresh = toInput(r, false);
        // Lo que pasó mientras no mirabas se anima (si es mucho, lo más viejo se aplica de una: ver MAX_QUEUE)
        const sync = fresh ? { id: fresh.id, tasks: fresh.tasks, stages: fresh.stages, status: fresh.status, gate: fresh.gate } : undefined;
        if (r.events.length) enqueue([...r.events.map((ev) => ({ ev, delay: 300 })), { ev: null, delay: 0, sync }]);
        else if (sync) syncRun(world, sync);
        publish();
        const poll = () =>
          read(source.runId, next, ctrl.signal)
            .then(onPoll)
            .catch(() => {})
            .finally(() => later(poll, pollMs));
        later(poll, pollMs);
        return true;
      });
    (saved ? resume(saved).catch(() => false) : Promise.resolve(false)).then((resumed) => {
      if (resumed || stopped) return;
      first()
        .then((first) => {
          if (stopped) return;
          const input = toInput(first, source.kind === "repetir");
          if (!input) throw new Error("No se pudo leer la sesión");
          order = first.state?.order ?? "";
          // En vivo, el estado real (terminada, frenada) va después de aplicar la historia, no antes
          world = createWorld(source.kind === "vivo" ? { ...input, status: undefined } : input);
          next = first.next;
          if (source.kind === "repetir") {
            enqueue(timeline(first.events, source.speed));
          } else {
            // Lo que ya pasó se aplica de una (la oficina queda como está la sesión ahora), menos lo del último minuto, que
            // se anima: la sesión recién lanzada arranca con Vos entrando con la orden
            const now = Date.now();
            // (recién lanzada: se anima desde el principio; si ya venía corriendo, solo lo de recién)
            const began = Date.parse(String(first.events[0]?.at ?? ""));
            const window = Number.isFinite(began) && now - began < RECENT_MS ? RECENT_MS : JUST_NOW_MS;
            const cut = first.events.findIndex((ev) => {
              const at = Date.parse(String(ev.at ?? ""));
              return Number.isFinite(at) && now - at < window;
            });
            const old = cut < 0 ? first.events : first.events.slice(0, cut);
            const recent = cut < 0 ? [] : first.events.slice(cut);
            for (const ev of old) applyEvent(world, ev, { instant: true });
            if (!recent.length) syncRun(world, input);
            settle(world);
            if (recent.length) {
              // El estado de la sesión va después de animar (como en cada lectura)
              enqueue([...recent.map((ev, i) => ({ ev, delay: i ? replayDelay(recent[i - 1].at, ev.at, ev.type, 1) : 300 })), { ev: null, delay: 0, sync: input }], false);
            }
            const poll = () =>
              read(source.runId, next, ctrl.signal)
                .then(onPoll)
                .catch(() => {
                  // Un corte momentáneo (el panel reiniciando, el puente sin señal): se reintenta en la próxima vuelta
                })
                .finally(() => later(poll, pollMs));
            later(poll, pollMs);
          }
          publish();
        })
        .catch((e: unknown) => {
          if (!stopped) onUpdate({ world: null, error: e instanceof Error ? e.message : "No se pudo leer la sesión", finished: false });
        });
    });
  }
  return () => {
    onStop();
    stopped = true;
    ctrl.abort();
    for (const t of timers) clearTimeout(t);
  };
}
