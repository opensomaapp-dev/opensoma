import type { IconName } from './ui';
import type { RunEvent } from '@/lib/types';
import { TOOL_CATALOG } from '@/constants/tool-catalog';

/** Un evento de la corrida en palabras simples (para la actividad en el celular). null = no se muestra. */
export type EventLine = { who: string; text: string; detail?: string; icon: IconName; tone: 'accent' | 'warn' | 'ok' | 'danger' | 'neutral' };

const s = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const list = (v: unknown) => (Array.isArray(v) ? v.map(s).filter(Boolean) : []);
/** Nombre de la herramienta como lo ve la persona (Claude Code, Codex…), no el id. */
const tool = (v: unknown) => TOOL_CATALOG[s(v)]?.name ?? s(v);
/** " → sigue en X" cuando la sesión pasó a la herramienta de respaldo. */
const next = (v: unknown, sin = '') => (v ? ` → sigue en ${tool(v)}` : sin);
const clock = (v: unknown) => {
  const d = new Date(s(v));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
};

// Mismos eventos y textos que la actividad del panel (panel/src/components/runs/RunLive.tsx), en corto. Se dejan
// afuera los de detalle técnico que en el celular son ruido (la actividad de cada herramienta, el comando de la
// verificación, archivos regenerados).
export function describe(e: RunEvent): EventLine | null {
  switch (e.type) {
    case 'run_started':
      return { who: 'opensoma', text: 'Arrancó la sesión', icon: 'rocket', tone: 'accent' };
    case 'step_started':
      return {
        who: s(e.role),
        text: `${e.task ? `empieza ${s(e.task)}` : 'empieza su parte'}${e.fallback ? ` en ${tool(e.tool)} (respaldo)` : ''}`,
        icon: 'play',
        tone: e.fallback ? 'warn' : 'accent',
      };
    case 'step_finished':
      return e.ok
        ? { who: s(e.role), text: `terminó${e.result ? ` → ${s(e.result)}` : ''}`, detail: s(e.summary) || undefined, icon: 'checkmark', tone: 'ok' }
        : { who: s(e.role), text: 'falló', detail: s(e.error), icon: 'close', tone: 'danger' };
    case 'handoff':
      return { who: s(e.from), text: `le devuelve ${e.task ? s(e.task) : 'el trabajo'} a ${s(e.to)}`, detail: s(e.text).slice(0, 400), icon: 'return-down-back', tone: 'warn' };
    case 'question_to_return':
      return { who: s(e.from), text: `le pide a ${s(e.to)} que corrija ${e.task ? s(e.task) : 'la tarea'}`, detail: 'Era una consulta, pero pide cambios: va como devolución.', icon: 'return-down-back', tone: 'warn' };
    case 'task':
      return { who: 'opensoma', text: `${s(e.task)} · ${s(e.title)} → ${s(e.status)}`, detail: s(e.reason) || undefined, icon: 'list', tone: 'neutral' };
    case 'dispatch': {
      const route = list(e.route);
      const added = list(e.added);
      const text = !route.length
        ? `${s(e.task)}: no se pudo decidir a quién le toca → recorrido completo del equipo`
        : added.length
          ? `${s(e.task)}: se suma ${added.join(', ')}`
          : `${s(e.task)}: ${route.join(' → ')}`;
      return { who: 'opensoma', text, detail: route.length ? s(e.reason) || undefined : undefined, icon: 'git-branch', tone: 'neutral' };
    }
    case 'gate':
      return { who: 'opensoma', text: 'Espera tu aprobación', detail: s(e.message), icon: 'pause-circle', tone: 'warn' };
    case 'project_task':
      return e.ok
        ? { who: 'opensoma', text: `${s(e.task)} se dio por terminada en el tablero del proyecto`, icon: 'checkmark-done', tone: 'ok' }
        : { who: 'opensoma', text: `${s(e.task)} no se pudo dar por terminada en el tablero del proyecto`, detail: s(e.error) || undefined, icon: 'pause-circle', tone: 'warn' };
    case 'person_action': {
      const by = (e.by ?? {}) as { via?: string; deviceName?: string | null; account?: string | null; floor?: string | null; fromFloor?: string | null };
      const what: Record<string, string> = {
        start: 'lanzó la sesión', approve: 'aprobó', reject: 'pidió cambios', resume: 'retomó la sesión', stop: 'detuvo la sesión',
        guide: 'dio una indicación', skip: 'salteó una tarea', role: 'cambió la herramienta de un rol', changes: 'pidió correcciones sobre el código',
        answer: 'respondió una consulta', takeover: 'tomó el control de un paso', return: 'devolvió el control de un paso',
        publish: 'publicó la sesión para otras PCs', bring: 'trajo esta sesión de otra PC',
      };
      const from = by.via === 'pc' ? `desde otra PC${by.fromFloor ? ` (${s(by.fromFloor)})` : ''}` : by.via === 'celular' ? `desde el celular${by.deviceName ? ` ${s(by.deviceName)}` : ''}` : `desde opensoma${by.floor ? ` en ${s(by.floor)}` : ''}`;
      return { who: s(by.account) || 'alguien', text: `${what[s(e.action)] ?? s(e.action)} · ${from}`, icon: 'person', tone: 'neutral' };
    }
    case 'gate_resolved':
      return e.decision === 'approved'
        ? { who: 'vos', text: 'Aprobaste', icon: 'checkmark-done', tone: 'ok' }
        : { who: 'vos', text: 'Pediste cambios', detail: s(e.feedback), icon: 'refresh', tone: 'warn' };
    case 'guidance':
      return { who: 'vos', text: `le diste una indicación a ${s(e.to)}`, detail: s(e.text).slice(0, 400), icon: 'chatbubble-ellipses', tone: 'accent' };
    case 'question':
      return { who: s(e.from), text: `le pregunta a ${s(e.to)}`, detail: s(e.text).slice(0, 400), icon: 'help-circle', tone: 'accent' };
    case 'answer':
      return { who: s(e.from), text: `le responde a ${s(e.to)}`, detail: s(e.text).slice(0, 400), icon: 'chatbubble', tone: 'accent' };
    case 'person_question':
      return { who: s(e.from), text: 'te hace una consulta', detail: s(e.text).slice(0, 400), icon: 'help-circle', tone: 'accent' };
    case 'person_answer':
      return { who: 'vos', text: `le respondiste a ${s(e.to)}`, detail: s(e.text).slice(0, 400), icon: 'chatbubble', tone: 'accent' };
    case 'verify':
      return {
        who: 'opensoma',
        text: `${e.ok ? 'La verificación pasó' : 'La verificación falló'}${e.task ? ` con ${s(e.task)}` : ' (final)'}`,
        detail: e.ok ? undefined : s(e.output).split('\n').slice(-6).join('\n') || undefined,
        icon: e.ok ? 'shield-checkmark' : 'warning',
        tone: e.ok ? 'ok' : 'danger',
      };
    case 'branch_integrated': {
      const conflicts = list(e.conflicts);
      return { who: 'opensoma', text: `se integró ${s(e.ref)} en ${s(e.task)}${conflicts.length ? ' con conflictos' : ' sin conflictos'}`, detail: conflicts.join(', ') || undefined, icon: 'git-merge', tone: conflicts.length ? 'warn' : 'neutral' };
    }
    case 'merge_combined':
      return { who: s(e.role), text: 'juntó las dos versiones: va directo a integrarse', detail: list(e.files).join(', ') || undefined, icon: 'git-merge', tone: 'neutral' };
    case 'integration_unblocked':
      return { who: 'opensoma', text: `${s(e.task)}: cambios sin guardar frenaban la integración → ${e.saved || list(e.restored).length ? 'resuelto' : 'no se pudo resolver'}`, detail: list(e.files).join(', ') || undefined, icon: 'git-merge', tone: 'warn' };
    case 'pr_review_loaded': {
      const prs = Array.isArray(e.prs) ? (e.prs as { number?: unknown }[]).map((p) => `PR #${s(p?.number)}`) : [];
      const errors = list(e.errors);
      return { who: 'opensoma', text: `revisión a resolver: ${s(e.pending)} punto(s) en ${prs.join(', ') || 'ningún PR'}`, detail: errors.length ? `No se pudo leer: ${errors.join('; ')}` : undefined, icon: 'chatbox-ellipses', tone: errors.length ? 'warn' : 'neutral' };
    }
    case 'deliverable':
      return { who: s(e.role), text: 'entregó', detail: s(e.value), icon: 'gift', tone: 'ok' };
    case 'pr_opened':
      return { who: 'opensoma', text: e.created ? 'abrió el pull request' : 'publicó la rama en GitHub', detail: s(e.url), icon: 'logo-github', tone: 'ok' };
    case 'delivery_skipped':
      return { who: s(e.role), text: 'no se lanzó', detail: s(e.reason) || undefined, icon: 'remove-circle', tone: 'warn' };
    case 'report':
      return { who: 'opensoma', text: 'La entrega está lista', icon: 'document-text', tone: 'ok' };
    case 'step_handoff':
      return { who: s(e.role), text: 'en manos de una persona (agente en pausa)', icon: 'hand-left', tone: 'warn' };
    case 'step_returned':
      return { who: s(e.role), text: 'devuelto al equipo: el agente cierra el paso', icon: 'return-up-forward', tone: 'accent' };
    case 'role_changed':
      return { who: s(e.role), text: `${e.reset ? 'vuelve a la herramienta del equipo' : 'en esta sesión pasa a'} ${tool(e.tool)}${e.model ? ` (${s(e.model)})` : ''}`, detail: 'Desde su próximo paso.', icon: 'swap-horizontal', tone: 'accent' };
    // Herramientas: límites, cortes y respaldo (la sesión sigue sola; acá se ve con cuál)
    case 'tool_limit':
      return { who: s(e.role), text: `${tool(e.tool)} se quedó sin uso${e.until ? ` hasta las ${clock(e.until)}` : ''}${next(e.next, ' → se espera')}`, detail: s(e.message) || undefined, icon: 'battery-dead', tone: 'warn' };
    case 'waiting_limit': {
      const tools = list(e.tools).map(tool);
      return { who: s(e.role) || 'opensoma', text: `Sin uso${tools.length ? ` en ${tools.join(', ')}` : ''}: sigue sola${e.until ? ` a las ${clock(e.until)}` : ' cuando se renueve'}`, icon: 'hourglass', tone: 'warn' };
    }
    case 'tool_no_session':
      return { who: s(e.role), text: `${tool(e.tool)} perdió la sesión${next(e.next)}`, detail: e.hint ? `Iniciá sesión de nuevo con ${s(e.hint)} en la PC y retomá la sesión.` : undefined, icon: 'key', tone: 'danger' };
    case 'tool_idle':
      return { who: s(e.role), text: `${tool(e.tool)} se colgó${e.minutes ? ` (${s(e.minutes)} min sin actividad)` : ''} y se cortó${next(e.next, ' → se reintenta')}`, icon: 'time', tone: 'warn' };
    case 'tool_slow':
      return { who: s(e.role), text: `${tool(e.tool)} tardó más de ${s(e.minutes)} min: se cortó${next(e.next)}`, icon: 'time', tone: 'warn' };
    case 'tool_failed':
      return { who: s(e.role), text: `${tool(e.tool)}${e.model ? ` (${s(e.model)})` : ''} no pudo con este paso${next(e.next)}`, detail: s(e.message) || undefined, icon: 'alert-circle', tone: 'warn' };
    case 'tool_rescue':
      return {
        who: s(e.role),
        text: `${s(e.reason)}${e.next ? ` → sigue con ${tool(e.next)}${e.model ? ` (${s(e.model)})` : ''}` : ' → no quedan herramientas instaladas'}`,
        detail: e.proven ? 'Es una que viene andando bien en esta sesión. La sesión no se frena.' : undefined,
        icon: 'swap-horizontal',
        tone: e.next ? 'warn' : 'danger',
      };
    case 'consumption_alert':
      return {
        who: s(e.role),
        text: e.kind === 'salida_gigante' ? 'Salida gigante: un comando le devolvió demasiado texto' : e.kind === 'tarea_cara' ? `${s(e.task)}: consumo muy por encima de lo normal` : 'La sesión consume muy por encima de lo normal',
        detail: s(e.text) || undefined,
        icon: 'flame',
        tone: e.kind === 'salida_gigante' ? 'warn' : 'danger',
      };
    case 'console_storm':
      return { who: s(e.role), text: `${tool(e.tool)} empezó a abrir ventanas de consola: se cortó para que no se trabe la PC${next(e.next)}`, icon: 'warning', tone: 'warn' };
    case 'escalated':
      return { who: s(e.role), text: `${s(e.reason)}: sigue con ${tool(e.to)} (más capaz) en vez de ${tool(e.from)}`, icon: 'trending-up', tone: 'warn' };
    case 'local_escalated':
      return { who: s(e.role), text: `el modelo local no pudo con esta parte${next(e.next)}`, detail: s(e.reason) || undefined, icon: 'trending-up', tone: 'warn' };
    case 'run_status':
      return { who: 'opensoma', text: `Sesión ${s(e.status)}`, detail: s(e.reason) || undefined, icon: 'flag', tone: e.status === 'done' ? 'ok' : e.status === 'running' ? 'accent' : 'danger' };
    default:
      return null;
  }
}
