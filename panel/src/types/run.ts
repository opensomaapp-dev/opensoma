/** Tipos de las corridas de `opensoma run` (espejo de src/run/engine.mjs). */

// Las verificadas por nombre y cualquier otra del catálogo (src/tools/catalog.mjs: Gemini, Droid, Amp…)
export type Tool = "claude-code" | "opencode" | "cursor" | "kiro" | "codex" | "copilot" | "ollama" | (string & {});

export type RunStatus =
  | "starting"
  | "running"
  | "waiting_approval"
  | "done"
  | "failed"
  | "stopped"
  | "blocked";

export type TaskStatus = "pending" | "running" | "done" | "blocked";

export type RunTask = {
  id: string;
  title: string;
  status: TaskStatus;
  reason?: string;
  attempts: Record<string, number>;
  dir?: string;
  /** Desarrollador que tomó la tarea (con varios: dev-backend, dev-frontend…). */
  role?: string;
  startSha?: string;
  endSha?: string;
  /** Tarea de un rol de cierre (corre al final, sobre todo integrado): no tiene código propio. */
  close?: boolean;
};

export type RunStep = {
  n: number;
  role: string;
  task: string | null;
  ok: boolean;
  result: string | null;
  costUsd: number | null;
  durationMs: number;
  error: string | null;
  at: string;
};

export type TeamSnapshot = {
  roles: { id: string; tool: Tool; model: string | null; replicas: number; access: string }[];
  flow: { from: string; to: string; when: string | null }[];
  gates: { after: string }[];
  limits: { maxCostUsd: number | null; maxAttemptsPerTask: number; maxParallel: number };
  runLevel: string[];
  pipeline: string[];
  close?: string[];
  /** Roles de entrega (después de la verificación final). */
  publish?: string[];
  verify?: string | null;
};

export type RunSpec = { kind: "notion" | "url" | "file" | "text"; value: string };

export type RunState = {
  id: string;
  order: string;
  team: string;
  /** Vino de otra PC (se trajo del repositorio remoto): no se retoma ni se publica desde acá. Ver `run/relay.mjs` */
  imported?: { from: { account: string | null; floor: string | null }; publishedAt: string | null; head: string; tasks: { done: number; total: number }; at: string } | null;
  /** La tarea del tablero del proyecto (el compartido entre PCs) que trabaja: al terminar la da por hecha. `doneAt`: ya lo hizo; `error`: no pudo */
  projectTask?: { id: string; title: string | null; by: { account: string | null; floor: string | null }; doneAt: string | null; error: string | null } | null;
  /** No la hizo un equipo: es la rama donde opensoma juntó lo de varios frentes del proyecto (`run/integrate.mjs`) */
  integration?: { fronts: string[]; head: string; by: { account: string | null; floor: string | null } } | null;
  /** La sesión anterior que esta continúa (su trabajo es el punto de partida) */
  continuesFrom?: { id: string; order: string; team: string | null; status: string; branch: string | null } | null;
  baseBranch: string;
  branch: string;
  integrationDir: string;
  /** project (por defecto): el equipo escribe en la carpeta del proyecto. worktrees: copias aisladas. */
  mode?: "project" | "worktrees";
  projectRoot?: string;
  /** git: commits y ramas. carpeta: versiones propias de opensoma (startSha / endSha son ids de versión). */
  versioning?: "git" | "carpeta";
  startSha?: string;
  status: RunStatus;
  reason: string | null;
  costUsd: number;
  gate: { key: string; message: string; at: string } | null;
  /** Aprobaciones ya dadas: el id del rol, "tasks:<rol>" (roles por tarea) o "final" */
  approvedGates?: string[];
  tasks: Record<string, RunTask>;
  /** Tareas del tablero de los roles de cierre (DevOps, documentador…), por id. */
  closeTaskInfo?: Record<string, RunTask>;
  /** Lo que entregaron los roles de entrega (links, archivos). */
  deliverables?: { role: string; value: string; at: string }[];
  steps: RunStep[];
  teamSnapshot?: TeamSnapshot;
  /** Herramienta y modelo cambiados solo para esta sesión (desde su tablero). */
  roleOverrides?: Record<string, { tool: string; model: string | null }>;
  /** El tech-lead revisó y no había nada pendiente. */
  nothingPending?: boolean;
  /** Consultas a la persona que siguen sin respuesta (lo calcula el servidor al leer la sesión) */
  pendingQuestions?: number;
  spec?: RunSpec | null;
  /** Título real de la página de Notion (lo completa el panel al leer la sesión) */
  specTitle?: string | null;
  questions?: number;
  verify?: { final: boolean; ok: boolean; output: string; durationMs: number; at: string } | null;
  report?: string | null;
  /** Pull request de corridas anteriores (el motor ya no publica: lo hace un agente de entrega). */
  pr?: { url: string; created: boolean; at: string } | null;
  /** Proceso del orquestador mientras trabaja */
  pid?: number;
  createdAt: string;
  updatedAt?: string;
};

export type RunSummary = {
  id: string;
  order: string;
  status: RunStatus;
  costUsd: number;
  createdAt: string;
  updatedAt: string;
  tasksDone: number;
  tasksTotal: number;
  /** Consultas de los agentes a la persona sin responder */
  pendingQuestions?: number;
  /** Rama de git de la sesión (null sin git) */
  branch?: string | null;
  /** Si la sesión se trajo de otra PC: de cuál (su nombre, o la cuenta) */
  importedFrom?: string | null;
  /** Equipo con el que trabaja (puede haber varios instalados) */
  team?: string | null;
  /** Especificación con la que trabajó (para avisar si se lanza otra sesión con la misma) */
  spec?: RunSpec | null;
  /** Título real de la página de Notion (el enlace pierde los acentos) */
  specTitle?: string | null;
  /** No llegó a arrancar: el error del CLI (ej. una integración sin acceso) */
  startFailed?: string;
  /** Terminó sin trabajo: quien arma las tareas dijo que todo ya estaba hecho */
  nothingPending?: boolean;
  /** El orquestador está vivo trabajando (para eliminarla hay que detenerla) */
  working?: boolean;
};

/** Consulta de un agente a la persona (`PARA: persona`). */
export type PersonQuestion = {
  id: string;
  run: string;
  from: string;
  task: string | null;
  question: string;
  at: string;
  answer: string | null;
  answeredAt: string | null;
  via: string | null;
};

type Base = { at: string };

export type RunEvent =
  | (Base & { type: "run_started"; order: string; spec?: RunSpec | null })
  | (Base & { type: "question"; from: string; to: string; task: string | null; text: string })
  | (Base & { type: "answer"; from: string; to: string; task: string | null; text: string })
  | (Base & { type: "person_question"; id: string; from: string; task: string | null; text: string })
  | (Base & { type: "person_answer"; id: string; to: string; task: string | null; via: string | null; text: string })
  | (Base & { type: "verify_started"; task: string | null; command: string })
  | (Base & { type: "verify"; task: string | null; ok: boolean; command: string; output: string; durationMs: number })
  | (Base & { type: "report"; path: string })
  | (Base & { type: "step_started"; step: number; role: string; tool: Tool; model: string | null; task: string | null; label: string; fallback?: boolean })
  | (Base & { type: "question_to_return"; from: string; to: string; task: string | null })
  | (Base & { type: "step_handoff" | "step_returned"; step: number; role: string; task: string | null; tool: Tool; sessionId: string })
  | (Base & { type: "pr_opened"; url: string; created: boolean })
  | (Base & { type: "deliverable"; role: string; value: string })
  | (Base & { type: "delivery_skipped"; role: string; reason: string })
  | (Base & { type: "local_escalated"; role: string; task: string | null; model: string; next: Tool; reason: string })
  | (Base & { type: "tool_idle"; tool: Tool; model?: string | null; role: string; task: string | null; minutes: number; next: Tool | null })
  | (Base & { type: "tool_slow"; tool: Tool; model?: string | null; role: string; task: string | null; minutes: number; next: Tool | null })
  // La persona le cambió herramienta/modelo a un rol en esta sesión (reset: volvió a la del equipo)
  | (Base & { type: "role_changed"; role: string; tool: Tool; model: string | null; reset?: boolean })
  // Indicación de la persona para destrabar la sesión (a un rol o a tareas)
  | (Base & { type: "guidance"; to: string; text: string })
  | (Base & { type: "tool_failed"; tool: Tool; model?: string | null; role: string; task: string | null; message: string; next: Tool | null })
  | (Base & { type: "console_storm"; tool: Tool; role: string; task: string | null; count: number; programs: string[]; next: Tool | null })
  // Consumo raro (src/run/consumption-alerts.mjs): una salida gigante, o una tarea o la sesión muy por encima de lo de siempre
  | (Base & { type: "consumption_alert"; kind: "salida_gigante" | "tarea_cara" | "sesion_cara"; step: number; role: string; task: string | null; tool: Tool; text: string; tokens?: number; usual?: number; factor?: number; chars?: number; count?: number; label?: string })
  // El rol se quedó sin herramientas que anden: se suman las que vienen andando bien en la sesión (proven) o las instaladas
  | (Base & { type: "tool_rescue"; role: string; task: string | null; reason: string; tools: Tool[]; next: Tool | null; model: string | null; proven: boolean })
  | (Base & { type: "escalated"; role: string; task: string | null; from: Tool; to: Tool; reason: string })
  | (Base & { type: "integration_autoresolved"; task: string; files: string[] })
  | (Base & { type: "merge_combined"; task: string; role: string; files: string[] })
  | (Base & { type: "branch_integrated"; task: string; ref: string; conflicts: string[] })
  // La ayuda entre oficinas: una tarea prestada a otra PC, que la tomó, que volvió para juntarse o que vuelve a hacerse acá
  | (Base & { type: "help_lent"; task: string; help: string; title?: string })
  | (Base & { type: "help_taken"; task: string; help: string; floor: string | null })
  | (Base & { type: "help_back"; task: string; help: string; floor: string | null; ref: string })
  | (Base & { type: "help_returned"; task: string; help: string; floor: string | null; reason: string | null })
  | (Base & { type: "pr_review_loaded"; prs: { number: number; url: string; threads: number; changes: boolean }[]; pending: number; file: string; errors: string[] })
  | (Base & { type: "tool_no_session"; tool: Tool; model?: string | null; role: string; task: string | null; message: string; hint: string | null; next: Tool | null })
  | (Base & { type: "tool_limit"; tool: Tool; model?: string | null; role: string; task: string | null; until: string; message: string; next: Tool | null })
  /** Todas sin uso (se espera a que se renueve una) o, con retry, un límite momentáneo: se espera y se reintenta la misma. */
  | (Base & { type: "waiting_limit"; role: string; task: string | null; tools: Tool[]; until: string; model?: string | null; retry?: number; message?: string })
  | (Base & { type: "activity"; step: number; role: string; task: string | null; kind: "tool" | "text"; text: string })
  | (Base & {
      type: "step_finished";
      step: number;
      role: string;
      task: string | null;
      ok: boolean;
      result: string | null;
      costUsd: number | null;
      /** Créditos que informó la herramienta (Kiro). */
      credits?: number | null;
      totalCostUsd: number;
      durationMs: number;
      error: string | null;
      summary: string;
      /** El paso no terminó: la corrida se detuvo, se cortó o se retomó mientras trabajaba (lo agrega el panel). */
      cut?: boolean;
    })
  | (Base & { type: "task"; task: string; title: string; status: TaskStatus; reason?: string })
  /** La tarea espera a otra de la sesión (lo que le falta lo hace esa): se pausa sin preguntarle nada a la persona. */
  | (Base & { type: "task_waiting"; task: string; title: string; role: string; waitFor: string[] })
  /** Volvió de esperar: la otra terminó y su trabajo ya está junto en la carpeta de la tarea. */
  | (Base & { type: "task_resumed"; task: string; title: string; role: string; waited: string[]; conflicts: string[] })
  | (Base & { type: "handoff"; task: string | null; from: string; to: string; when: string; attempt: number; text: string })
  /** Pedido de la persona: la IA por defecto decide qué roles intervienen (route null = recorrido completo). */
  | (Base & { type: "dispatch_started"; task: string })
  /** Trabajo de opensoma sin agente en una tarea (copia de trabajo, integración). */
  | (Base & { type: "task_phase"; task: string; phase: "preparando" | "integrando" })
  /** Archivos sin guardar que frenaban la integración: se guardaron (o se restauraron si solo cambiaban finales de línea). */
  | (Base & { type: "integration_unblocked"; task: string; files: string[]; saved: boolean; restored?: string[] })
  /** Archivos del repositorio que regeneró la verificación, guardados. */
  | (Base & { type: "regenerated_saved"; files: string[]; command: string })
  | (Base & { type: "dispatch"; task: string; route: string[] | null; added?: string[]; reason: string })
  | (Base & { type: "gate"; key: string; message: string })
  | (Base & { type: "gate_resolved"; key: string; decision: "approved" | "rejected"; feedback?: string })
  // Quién hizo algo sobre la sesión (lo anota el panel al recibir el pedido: `lib/who.ts`)
  | (Base & { type: "person_action"; action: string; by: { via: "panel" | "celular" | "pc"; device: string | null; deviceName: string | null; account: string | null; floor: string | null; fromFloor?: string | null }; gate?: string; task?: string; role?: string; tool?: string; step?: number })
  // La sesión terminó y dio por hecha su tarea del tablero del proyecto (o no pudo: sin conexión, la tomó otra PC)
  | (Base & { type: "project_task"; task: string; title: string | null; ok: boolean; error?: string | null })
  | (Base & { type: "run_status"; status: RunStatus; reason: string; totalCostUsd?: number });
