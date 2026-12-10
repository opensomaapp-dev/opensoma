/**
 * Lo que el inicio le puede pedir a opensoma (`desktop/preload.cjs`) y la forma de lo que devuelve. El inicio corre
 * siempre dentro de la app, pero cada cosa se pide con `?.`: así una versión vieja de la app, o abrir la página sola
 * para desarrollar, no rompe la pantalla.
 */

/** Un proyecto reciente de esta PC. */
export type Recent = {
  path: string;
  name: string;
  initialized: boolean;
  hasTeam?: boolean;
  openedAt?: string;
};

/** Consumo de un proyecto en un día con una herramienta (lo arma el motor: projects-overview.mjs → daily). */
export type DayRow = {
  d: string;
  t: string;
  tok: number;
  in: number;
  out: number;
  cr: number;
  cw: number;
  calls: number;
  fail: number;
  ms: number;
  cred: Record<string, number>;
  st?: number;
  rw?: number;
};

export type Working = {
  tool: string;
  role: string;
  task?: string;
  since?: string;
};
export type Current = {
  id: string;
  title: string;
  status: string;
  startedAt?: string;
  tasksTotal: number;
  tasksDone: number;
  tasksRunning: number;
  working?: Working[];
};
export type RunRow = {
  day?: string;
  status: string;
  active?: boolean;
  tasksDone: number;
  tasksTotal: number;
};
export type Attention = {
  kind: string;
  title: string;
  text: string;
  at?: string;
  run: string;
};

/** El resumen de un proyecto (consumo, sesiones, tareas). */
export type Overview = {
  path: string;
  error?: string;
  lastAt?: string;
  daily?: DayRow[];
  runs?: RunRow[];
  current?: Current[];
  attention?: Attention[];
  doneTasks?: { d: string; tok: number }[];
  consumption: { tokens: number; byDay: number[] };
  sessions: {
    total: number;
    active: number;
    withProblems: number;
    teams?: string[];
    last?: { status: string; title: string; updatedAt?: string };
  };
  tasks: { done: number; total: number };
};

/** Una herramienta de IA del catálogo del motor. */
export type Tool = {
  id: string;
  nombre: string;
  de: string;
  tipo: "verificado" | "experimental" | "consola";
  logo?: string;
  color: string;
  letras?: string;
  instalar: string;
  login: string;
  docs: string;
  nota?: string;
};

export type AgentState = "lista" | "sin-sesion" | "no-instalada";
export type Prefs = {
  defaultTool: string | null;
  defaultModel: string | null;
  estado: Record<string, AgentState>;
  detalle?: Record<string, string>;
  cuenta?: Record<string, string>;
};

export type Projection = {
  perHour: number;
  exhaustAt?: number;
  beforeReset?: boolean;
  soon?: boolean;
};
export type PlanWindow = {
  usedPercent: number | null;
  resetsAt?: number;
  renewed?: boolean;
  projection?: Projection;
};
export type Plans = {
  usage?: Record<
    string,
    {
      plan?: string;
      at?: number;
      windows?: Record<string, PlanWindow>;
      monthCredits?: number;
      monthProjection?: number;
    }
  >;
  exhausted?: Record<string, { until: number }>;
};

export type Phone = { id: string; nombre: string; desde: string };
export type PhoneState = {
  estado?: "conectado" | "conectando" | string;
  error?: string;
  celulares?: Phone[];
};

export type Visibility = "private" | "public" | "local" | "unknown";
export type Repo = {
  id: string;
  name: string;
  where: string;
  visibility: Visibility;
  /** El usuario con el que entra, si se cargó una cuenta o se inició sesión en opensoma (si no, la cuenta de git de la PC) */
  account?: string | null;
  /** Con qué se inició sesión («github», «gitlab»); null: usuario y clave de acceso */
  signIn?: string | null;
  /** La sesión venció o fue revocada: hay que iniciarla de nuevo */
  signInAgain?: boolean;
};
/** Cómo se puede entrar a una dirección con el navegador, y cómo se está entrando. */
export type SignInState = {
  https: boolean;
  host: string | null;
  provider: string | null;
  providerName: string | null;
  /** Falta registrar opensoma en ese servidor (o cargar su identificador) */
  needsApp: boolean;
  ownApp: boolean;
  account: { user: string; provider: string | null; expiresAt: string | null; invalid: boolean } | null;
};
export type ProbeStep = { id: string; ok: boolean; detail?: string };
export type ConnectResult = {
  ok: boolean;
  steps?: ProbeStep[];
  repo: Repo;
  repos: Repo[];
};

export type Floor = {
  id: string;
  nombre: string;
  enLinea: boolean;
  proyecto?: string;
};
export type FloorItem = {
  id: string;
  name: string;
  // Quién trabaja en cada sesión llega como en esta PC (rol, herramienta, tarea); una versión anterior mandaba solo
  // los nombres
  current?: (Omit<Current, "working"> & { working?: (Working | string)[] })[];
};

export type Theme = "claro" | "oscuro" | "sistema";

export type Studio = {
  i18n?: { locale: string; preference?: string };
  idioma?: (idioma: string) => Promise<void>;
  tema?: (tema?: Theme) => Promise<Theme>;
  recent: () => Promise<Recent[]>;
  pick: (title: string) => Promise<string | null>;
  info: (dir: string) => Promise<{ initialized: boolean }>;
  init: (dir: string) => Promise<{ ok: boolean; output?: string }>;
  open: (dir: string, route?: string) => Promise<void>;
  forget: (dir: string) => Promise<Recent[]>;
  version: () => Promise<string>;
  oficinaMini?: (dir: string, runId: string) => Promise<string | null>;
  herramientas: () => Promise<Tool[]>;
  agentesEstado: (fresh?: boolean) => Promise<Prefs>;
  agenteDefecto: (tool: string | null, model: string | null) => Promise<Partial<Prefs>>;
  modelos: (tool: string) => Promise<{ models?: { id: string; label: string; group: string }[] }>;
  proyectosResumen: () => Promise<Overview[]>;
  planes?: () => Promise<Plans>;
  repositorios?: {
    lista: () => Promise<{ repos: Repo[] }>;
    conectar: (url: string, nombre: string | null, cuenta?: { usuario: string; clave: string }) => Promise<ConnectResult>;
    quitar: (id: string) => Promise<{ repos: Repo[] }>;
    proyectos: (id: string) => Promise<{ proyectos: { name: string }[] }>;
    invitacion?: (id: string) => Promise<{ codigo: string }>;
    abrirInvitacion?: (codigo: string) => Promise<{ url: string; nombre: string | null }>;
    sesion?: {
      estado: (url: string) => Promise<SignInState>;
      iniciar: (url: string) => Promise<{ needsApp?: boolean; userCode?: string; verificationUri?: string; providerName?: string }>;
      esperar: (url: string) => Promise<{ ok: boolean; user?: string; reason?: string; estado?: SignInState; repos?: Repo[] }>;
      cancelar: (url: string) => Promise<unknown>;
      cerrar: (url: string) => Promise<{ estado: SignInState; repos: Repo[] }>;
      app: (url: string, cliente: string) => Promise<SignInState>;
    };
  };
  movil?: {
    estado: () => Promise<PhoneState>;
    qr?: () => Promise<{ qr: string; codigo: string; vence: number }>;
    onCambio?: (cb: (s: PhoneState) => void) => () => void;
  };
  pisos?: {
    lista: () => Promise<{ pisos?: Floor[]; cuenta?: string; error?: string }>;
    pedir: (
      pc: string,
      ruta: string,
    ) => Promise<{
      status: number;
      body?: { items?: FloorItem[]; error?: string };
    }>;
  };
};

export const studio = (globalThis as unknown as { studio?: Studio }).studio;

/** El motivo de un error de la app, sin el envoltorio que le pone Electron. */
export const reason = (err: unknown) => String((err as Error)?.message ?? err).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
