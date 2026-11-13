/** Lo que opensoma (Electron) le ofrece al panel para las terminales. En el navegador, sin opensoma, no existe. */
export type StudioTerminal = {
  /** Terminal de un paso que tomó una persona (sesión del agente) */
  open: (runId: string, step: number, cols: number, rows: number) => Promise<{ id: string; buffer: string; exited: boolean }>;
  /** Consola nativa de una herramienta, como el agente de un rol si se puede (ej. para iniciar sesión) */
  openConsole: (
    tool: string,
    role: string | null,
    /** id de la sesión (se pueden abrir varias de la misma herramienta); con el mismo id se vuelve a enganchar */
    session: string,
    cols: number,
    rows: number,
    /** En vez de la consola, el login de esa herramienta en una integración que no acepta el de opensoma (ej. Figma) */
    login?: string | null,
  ) => Promise<{ id: string; buffer: string; exited: boolean; title: string; hint: string | null; asRole: boolean }>;
  /** Terminal del sistema (PowerShell en Windows) en la carpeta del proyecto; con el mismo id se vuelve a enganchar */
  openShell?: (session: string, cols: number, rows: number) => Promise<{ id: string; buffer: string; exited: boolean; title: string; cwd: string }>;
  input: (id: string, data: string) => void;
  resize: (id: string, cols: number, rows: number) => void;
  close: (id: string) => void;
  onData: (cb: (p: { id: string; data: string }) => void) => () => void;
  onExit: (cb: (p: { id: string; exitCode: number }) => void) => () => void;
};

declare global {
  interface Window {
    studio?: {
      terminal?: StudioTerminal;
      movil?: StudioMobile;
      pisos?: StudioPisos;
      dictado?: () => Promise<{ ok: boolean; system?: "windows" | "mac"; error?: string }>;
      panelNuevo?: { hay: () => Promise<boolean>; usar: () => Promise<boolean>; onListo: (cb: () => void) => () => void };
      /** Avisarle a opensoma que cambió el idioma: rearma el menú de la ventana y el inicio (el panel ya lo guardó) */
      idiomaCambiado?: () => Promise<void>;
    };
  }
}

/** Conexión de opensoma con el puente del celular (pantalla Mobile). */
export type MobileStatus = {
  estado: "desconectado" | "conectando" | "conectado" | "error";
  error: string | null;
  puente: string | null;
  /** true = el puente de opensoma (con cuentas); false = uno propio */
  oficial: boolean;
  pcId: string;
  /** Los vinculados: celulares y, con `visor`, otras PCs de la cuenta que miran las sesiones de esta (solo leer) */
  celulares: { id: string; nombre: string; desde: string; visor?: boolean }[];
  /** Email de la cuenta de opensoma con la que entró esta PC */
  cuenta: string | null;
};
export type StudioMobile = {
  estado: () => Promise<MobileStatus>;
  configurar: (url: string) => Promise<MobileStatus>;
  codigo: () => Promise<{ codigo: string; vence: number; puente: string; pcId: string }>;
  desvincular: (id: string) => Promise<boolean>;
  pedirCodigo: (email: string) => Promise<{ ok: boolean; vence: number }>;
  entrar: (email: string, codigo: string) => Promise<MobileStatus>;
  salir: () => Promise<MobileStatus>;
  /** Carpeta donde se crean los proyectos nuevos que se piden desde el celular */
  carpeta: () => Promise<string>;
  elegirCarpeta: () => Promise<string>;
  onCambio: (cb: (s: MobileStatus) => void) => () => void;
};
/** Otra PC de la misma cuenta de opensoma: un «piso» de la Oficina. */
export type Piso = { id: string; nombre: string; proyecto: string | null; enLinea: boolean };
/** Las otras PCs de la cuenta: la lista y leer algo de una (solo mirar, con la lista cerrada del celular). */
export type StudioPisos = {
  lista: () => Promise<{ cuenta: string | null; pisos: Piso[]; error?: string }>;
  pedir: (pc: string, ruta: string) => Promise<{ status: number; body: unknown }>;
};
export const studioPisos = () => (typeof window !== "undefined" ? window.studio?.pisos ?? null : null);

export const studioMobile = () => (typeof window !== "undefined" ? window.studio?.movil ?? null : null);

export const studioTerminal = () => (typeof window !== "undefined" ? window.studio?.terminal ?? null : null);
