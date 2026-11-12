/** Lo que el celular usa de las respuestas del panel (espejo parcial de panel/src/types/run.ts). */

export type RunStatus = 'starting' | 'running' | 'waiting_approval' | 'done' | 'failed' | 'stopped' | 'blocked';

export type RunSummary = {
  id: string;
  order: string;
  status: RunStatus;
  costUsd: number;
  createdAt: string;
  updatedAt: string;
  tasksDone: number;
  tasksTotal: number;
  pendingQuestions?: number;
  /** Rama de la sesión, el equipo que la hizo (si no es el por defecto) y si está trabajando ahora */
  branch?: string | null;
  team?: string | null;
  working?: boolean;
};

/** GET /api/runs: las sesiones y de cuál partió la carpeta del proyecto (donde está ahora). */
export type RunsList = { items: RunSummary[]; current?: { runId: string | null; branch: string | null } | null };

/** GET /api/teams: los equipos instalados en el proyecto (el por defecto primero). */
export type InstalledTeam = { name: string; isDefault: boolean; roles: number; description: string; error?: string };

export type RunTask = { id: string; title: string; status: 'pending' | 'running' | 'done' | 'blocked'; reason?: string; role?: string; close?: boolean };

export type RunState = {
  id: string;
  order: string;
  status: RunStatus;
  reason: string | null;
  /** Proceso del orquestador mientras trabaja (cambia al aprobar o retomar: así se sabe que arrancó). */
  pid?: number;
  costUsd: number;
  gate: { key: string; message: string; at: string } | null;
  tasks: Record<string, RunTask>;
  closeTaskInfo?: Record<string, RunTask>;
  deliverables?: { role: string; value: string; at: string }[];
  steps: { n: number; role: string; task: string | null; ok: boolean }[];
  /** Foto del equipo al empezar: roles, etapas, aprobaciones y devoluciones (para las tarjetas de cada agente). */
  teamSnapshot?: {
    roles: { id: string; tool: string; model: string | null; replicas: number }[];
    flow?: { from: string; to: string; when: string | null }[];
    gates?: { after: string }[];
    runLevel: string[];
    pipeline: string[];
    close?: string[];
    publish?: string[];
  };
  /** Aprobaciones ya dadas: el id del rol, "tasks:<rol>" o "final". */
  approvedGates?: string[];
  createdAt: string;
  updatedAt?: string;
};

export type RunEvent = { at: string; type: string; [k: string]: unknown };

export type RunDetail = {
  state: RunState | null;
  events: RunEvent[];
  next: number;
  cliLog: string | null;
  report: string | null;
  stale: boolean;
};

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

export type ProposalSummary = { id: string; status: string; createdAt: string; updatedAt: string; company: string; tool: string | null };

export type ProposalDetail = {
  state: { id: string; status: string; error?: string | null; input?: { company?: string; process?: string } };
  proposal: string | null;
  team: { name?: string; roles?: Record<string, { tool?: string; description?: string }> } | null;
  skills: { name: string }[];
  rules: { name: string }[];
  activity: { at?: string; kind?: string; text?: string }[];
  stale: boolean;
  hasCurrentTeam: boolean;
};

/** Chat directo con una herramienta instalada en la PC (Claude Code, Codex…). */
export type ChatTool = { id: string; name: string; installed: boolean; ready: boolean };
export type ChatSummary = {
  id: string;
  tool: string;
  access: 'read-only' | 'write';
  status: 'lista' | 'pendiente' | 'trabajando' | 'fallo';
  createdAt: string;
  updatedAt: string;
  title: string;
  last: { from: 'persona' | 'agente'; text: string } | null;
  count: number;
};
export type ChatMessage = {
  from: 'persona' | 'agente';
  text: string;
  at: string;
  tool?: string;
  costUsd?: number | null;
  durationMs?: number | null;
  adjuntos?: { id: string; nombre: string; tipo: string; bytes: number }[];
};
export type ChatDetail = {
  id: string;
  tool: string;
  access: 'read-only' | 'write';
  status: ChatSummary['status'];
  error?: string | null;
  messages: ChatMessage[];
  activity: { at: string; turn: number; type: string; kind?: string; text: string }[];
  stale: boolean;
};
