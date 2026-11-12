import type { Actor, FeedItem, Hit, TaskInfo } from './game/engine';
import type { Achievement, LevelResult, OfficeStats } from './game/stats';

/**
 * Lo que la escena (el juego, que corre en su WebView) le cuenta a la pantalla de la Oficina para sus ventanas
 * holográficas: una foto del mundo, sin lo que solo sirve para animar. Se manda cuando algo cambia (a lo sumo unas
 * veces por segundo): el puente entre los dos lados es asíncrono y todo tiene que ser JSON.
 */
export type OfficeSnap = {
  title: string;
  status: string;
  questions: number;
  gate: { message: string; role: string | null } | null;
  rack: 'quiet' | 'busy' | 'ok' | 'fail';
  checks: { ok: number; fail: number };
  /** Aviso de consumo alto (la pantalla de consumo en rojo). */
  alert: string | null;
  /** Estado de cada tarea (para las columnas del pizarrón) y lo que se sabe de cada una. */
  tasks: Record<string, string>;
  taskInfo: Record<string, TaskInfo>;
  feed: FeedItem[];
  /** Cada robot, con su terminal (`term`: lo que hace en vivo, las últimas líneas). */
  actors: Pick<Actor, 'key' | 'role' | 'state' | 'tool' | 'model' | 'task' | 'last' | 'asking' | 'term' | 'chatWork'>[];
  /** Observabilidad de la sesión (en la demo, inventada); `null` mientras se lee. */
  stats: OfficeStats | null;
  /** La repetición o la demo terminaron (para «Ver de nuevo»). */
  finished: boolean;
  /** El informe final ya está sobre la mesa (tocándola se lee). */
  report: boolean;
  /** El resultado para la pantalla de fin de nivel, cuando la sesión terminó bien (`null` si no). */
  level: LevelResult | null;
  /** Las cartas de logro que lleva ganadas cada agente (y el equipo), las más raras primero. */
  achievements: Achievement[];
  /** Cuántos eventos de la sesión se aplicaron (sube solo con cada novedad de la sesión). */
  version: number;
  /**
   * Las zonas de un equipo grande (`null` con uno chico): su nombre y sus tareas, cada una en la columna en que la ve
   * esa zona (`zoneTasks` del motor). Para el tablero que se abre al tocar su tablero.
   */
  zones: { key: string; label: string; tasks: Record<string, string> }[] | null;
};

/** El robot de cada rol (y el tuyo, `vos`) como imagen PNG chica, para las ventanas (las dibuja la escena con su arte). */
export type Avatars = Record<string, string>;

export type { Hit };
