"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerDownLeft,
  Minus,
  KeyRound,
  PauseCircle,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Wrench,
} from "lucide-react";
import { toast } from "sonner";
import { ChipMultiSelect } from "@/components/packs/ChipMultiSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { TeamSaveError, getTeam, saveSecret, saveTeam } from "@/lib/api/team";
import { ExportTeamButton, ImportTeamButton } from "@/components/team/TeamShare";
import { ModelPicker } from "@/components/team/ModelPicker";
import { OllamaModelsButton } from "@/components/team/OllamaModels";
import { RoleAvatar, agentColors } from "@/components/runs/RoleAvatar";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { ToolLimitsBanner } from "@/components/runs/ToolLimitsBanner";
import {
  NOTION_MCP,
  RETURN_TO_DEV,
  customPreset,
  type McpDraft,
  type RoleDraft,
  STAGE_LABEL,
  type TeamDraft,
  draftFromEditor,
  draftToYaml,
  duplicateRole,
  newKey,
  roleFromPreset,
} from "@/lib/team-draft";
import { cn } from "@/lib/utils";
import type { Stage, TeamEditorData, ToolId } from "@/types/team";
import { IntegrationIcon } from "./IntegrationIcon";
import { CATALOG_ROLE_TOOLS, EXPERIMENTAL_TOOLS, TOOL_CATALOG, TOOL_NAMES as CATALOG_NAMES } from "@/lib/tools";
import { Loading } from "@/components/feedback/Loading";
import { tr } from "@/i18n/text";

// Ollama no es una herramienta aparte: es el modelo (ollama/<modelo>) de OpenCode, Codex o Claude Code
const TOOLS: ToolId[] = ["claude-code", "codex", "opencode", "cursor", "kiro", "copilot"];
const TOOL_NAMES: Record<string, string> = { ...CATALOG_NAMES, ollama: tr("Ollama (local)") };

/**
 * Dentro del proyecto solo se ofrecen las instaladas (y la que el rol ya usa, aunque no esté: así se ve el aviso).
 * El catálogo completo, para instalar otras, está en la pantalla de inicio de opensoma.
 */
function experimentalChoices(data: TeamEditorData, current?: ToolId): ToolId[] {
  return EXPERIMENTAL_TOOLS.filter((t) => data.available.tools[t] || t === current);
}
function verifiedChoices(data: TeamEditorData, current?: ToolId): ToolId[] {
  // Las de adaptador propio y las del catálogo ya probadas en sesiones (Kilo Code, Qoder)
  const tested = CATALOG_ROLE_TOOLS.filter((t) => !EXPERIMENTAL_TOOLS.includes(t));
  return [...TOOLS, ...tested].filter((t) => data.available.tools[t] || t === current);
}

function ToolOptions({ data, current }: { data: TeamEditorData; current: ToolId }) {
  const extra = experimentalChoices(data, current);
  return (
    <>
      {verifiedChoices(data, current).map((t) => (
        <option key={t} value={t}>
          {TOOL_NAMES[t]}
          {data.available.tools[t] ? "" : " " + tr("(no instalado)")}
        </option>
      ))}
      {extra.length ? (
        <optgroup label={tr("Experimentales (sin probar en opensoma)")}>
          {extra.map((t) => (
            <option key={t} value={t}>
              {TOOL_NAMES[t]}
              {data.available.tools[t] ? "" : " " + tr("(no instalado)")}
            </option>
          ))}
        </optgroup>
      ) : null}
    </>
  );
}

/** Instalación oficial de cada CLI en Windows (PowerShell); las del catálogo, la de su ficha. */
const INSTALL: Record<ToolId, string> = {
  ...Object.fromEntries(TOOL_CATALOG.map((t) => [t.id, t.install])),
  "claude-code": tr("irm https://claude.ai/install.ps1 | iex"),
  opencode: "npm install -g opencode-ai",
  cursor: tr("irm 'https://cursor.com/install?win32=true' | iex"),
  codex: tr("npm install -g @openai/codex y después: codex login (con tu cuenta de ChatGPT)"),
  kiro: tr("Instalador de https://kiro.dev/cli (en Windows, antes: winget install --id Microsoft.VCRedist.2015+.x64 -e)"),
  copilot: tr("npm install -g @github/copilot y después: copilot login (con tu cuenta de GitHub)"),
  ollama: tr("winget install --id Ollama.Ollama -e y después: ollama pull qwen3:4b"),
};

const STAGES: Stage[] = ["plan", "task", "close", "publish"];

export function TeamEditor() {
  // El equipo puede cambiar fuera de esta pantalla (un pack, Armar con IA, la terminal): se relee al abrirla
  const q = useQuery({ queryKey: ["team"], queryFn: getTeam, staleTime: Infinity, refetchOnMount: "always" });
  if (q.isError) return <p className="p-6 text-ui text-danger">{q.error instanceof Error ? q.error.message : tr("No se pudo leer el equipo")}</p>;
  if (!q.data) return <Loading className="p-6" label={tr("Cargando equipo…")} />;
  // key: al guardar se relee el equipo y el editor arranca de lo guardado
  return <Editor key={q.dataUpdatedAt} data={q.data} reload={async () => void (await q.refetch())} />;
}

function Editor({ data: initial, reload }: { data: TeamEditorData; reload: () => Promise<void> }) {
  const [data, setData] = useState(initial);
  const [draft, setDraft] = useState<TeamDraft | null>(() => draftFromEditor(initial, initial.projectName));
  // (desde Equipos, «Editar» en la tarjeta de un agente abre directo su ficha: ?role=<id>)
  const [editing, setEditing] = useState<string | null>(() => {
    const id = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("role");
    // (la clave de cada rol es la del borrador recién armado: cada armado inventa claves nuevas)
    return (id && draft?.roles.find((r) => r.id === id)?.key) || null;
  });
  const [problems, setProblems] = useState<string[]>(initial.problems);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const markSecretSet = async (name: string) =>
    setData((d) => ({
      ...d,
      secrets: [...d.secrets.filter((s) => s.name !== name), { name, set: true }],
    }));

  const update = (fn: (d: TeamDraft) => TeamDraft) => {
    setDraft((d) => (d ? fn(d) : d));
    setDirty(true);
  };
  const updateRole = (key: string, patch: Partial<RoleDraft>) =>
    update((d) => ({ ...d, roles: d.roles.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const res = await saveTeam(draftToYaml(draft));
      setProblems([]);
      if (res.conflicts.length) {
        toast.warning(tr("Guardado, pero {length} archivo(s) editados a mano no se regeneraron", { length: res.conflicts.length }));
      } else {
        toast.success(tr("Equipo guardado · {written} archivo(s) de agentes generados", { written: res.written }));
      }
      await reload();
    } catch (err) {
      if (err instanceof TeamSaveError && err.problems.length) setProblems(err.problems);
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  if (!draft) {
    return (
      <div className="h-full overflow-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-4 p-6">
          <section className="rounded-container border border-line bg-surface p-6">
            <h2 className="text-[18px] font-semibold text-ink">{tr("Armá tu equipo")}</h2>
            <p className="mt-2 text-ui text-ink-muted">
              {tr("Cada rol es un agente autónomo en la herramienta que elijas (Claude Code, Codex, Cursor, OpenCode o Kiro), con sus skills, reglas y herramientas. Trabajan solos, se consultan entre ellos y entregan el resultado revisado.")}
            </p>
            {!data.available.packTeams.length && !data.available.bases.length ? (
              <p className="mt-3 rounded border border-line bg-surface-hover p-3 text-ui text-ink-muted">
                {tr("Todavía no hay agentes en este proyecto. Importá un pack (abajo,")} <strong className="text-ink">{tr("Importar")}</strong>{tr(") o creá tus agentes, skills y reglas en Proyecto.")}
              </p>
            ) : null}
            {data.available.packTeams.filter((t) => !t.error).length ? (
              <>
                <p className="mt-4 text-ui font-medium text-ink">{tr("Equipos listos de tus packs (con sus skills y rules):")}</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {data.available.packTeams
                    .filter((t) => !t.error)
                    .map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          const next = draftFromPackTeam(data, t.id);
                          if (next) {
                            setDraft(next);
                            setDirty(true);
                          }
                        }}
                        className="rounded border border-accent bg-accent-tint p-3 text-left hover:bg-surface-hover"
                      >
                        <span className="flex items-center gap-1.5 text-ui font-semibold text-ink">
                          <Sparkles size={14} className="text-accent" aria-hidden /> {t.name}
                        </span>
                        <span className="mt-1 block text-meta text-ink-muted">{t.roles} {tr("roles, listos para usar")}</span>
                      </button>
                    ))}
                </div>
              </>
            ) : null}
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => {
                  setDraft({ name: data.projectName, verify: data.suggestedVerify, maxCost: "30", maxAttempts: "3", maxParallel: "2", maxSteps: "150", idleMinutes: "10", stepMinutes: "", failover: "auto", ollamaUrl: "", ollamaModel: "", mcp: [], roles: [] });
                  setDirty(true);
                }}
                className="rounded border border-dashed border-line-strong p-3 text-left hover:border-accent"
              >
                <span className="text-ui font-semibold text-ink">{tr("Empezar de cero")}</span>
                <span className="mt-1 block text-meta text-ink-muted">{tr("Agregás cada rol a mano.")}</span>
              </button>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4">
              <ImportTeamButton hasTeam={false} onImported={reload} />
              <span className="text-meta text-ink-muted">
                {tr("Un")} <strong className="text-ink-muted">{tr("pack")}</strong> {tr("(.zip o .rar) con agentes, skills y equipos listos, o un")}{" "}
                <strong className="text-ink-muted">{tr("equipo")}</strong> {tr("que exportaste en otra PC (.soma-team.json).")}
              </span>
            </div>
            <p className="mt-3 text-meta text-ink-faint">
              {tr("Cada agente toma las skills y reglas de tus packs. Podés replicar un rol para que trabaje en varias tareas a la vez, duplicar un agente para especializarlo y elegir la herramienta de cada uno.")}
            </p>
          </section>
        </div>
      </div>
    );
  }

  const mcpNames = draft.mcp.map((m) => m.name).filter(Boolean);
  const editingRole = draft.roles.find((r) => r.key === editing) ?? null;

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-[1500px] flex-col gap-4 p-4 sm:p-6">
        <header className="flex flex-wrap items-end gap-3">
          <div className="flex min-w-60 flex-col gap-1">
            <Label htmlFor="team-name">{tr("Nombre del equipo")}</Label>
            <Input id="team-name" value={draft.name} onChange={(e) => update((d) => ({ ...d, name: e.target.value }))} className="w-72" />
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-meta text-ink-muted">{tr("Plantilla")}</span>
            <select
              className="h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink"
              value=""
              onChange={(e) => {
                const id = e.target.value;
                e.target.value = "";
                if (!id) return;
                if (draft.roles.length && !window.confirm(tr("Esto reemplaza los roles actuales por los de la plantilla. ¿Seguimos?"))) return;
                const next = draftFromPackTeam(data, id.replace(/^pack:/, ""));
                if (next) update(() => next);
              }}
              aria-label={tr("Cargar un equipo de tus packs")}
            >
              <option value="">{data.available.packTeams.length ? tr("Cargar equipo de un pack…") : tr("Sin equipos en tus packs")}</option>
              {data.available.packTeams.length ? (
                <optgroup label={tr("De tus packs")}>
                  {data.available.packTeams.map((t) => (
                    <option key={t.id} value={`pack:${t.id}`} disabled={Boolean(t.error)}>
                      {t.name} ({t.roles} {tr("roles)")}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          </label>
          <TeamSummary draft={draft} />
          <div className="ml-auto flex items-center gap-2">
            {dirty ? <span className="text-meta text-warn">{tr("Cambios sin guardar")}</span> : <span className="text-meta text-ink-faint">{tr("Guardado")}</span>}
            <Link href="/sessions" className="text-ui text-ink-muted hover:text-ink">
              {tr("Ver sesiones")}
            </Link>
            <ImportTeamButton hasTeam={data.exists} onImported={reload} />
            <ExportTeamButton disabled={!data.exists} dirty={dirty} />
            <Button onClick={save} disabled={saving || !draft.roles.length}>
              <Save aria-hidden /> {saving ? tr("Guardando…") : tr("Guardar y generar agentes")}
            </Button>
          </div>
        </header>

        {dirty ? (
          <section className="flex flex-wrap items-center gap-3 rounded border border-warn bg-warn-tint px-4 py-3 text-ui text-ink" role="status">
            <PauseCircle size={18} className="text-warn" aria-hidden />
            <span className="min-w-0 flex-1">
              {data.exists
                ? tr("Tenés cambios sin guardar. Los agentes se actualizan recién al guardar.")
                : tr("Este equipo todavía no está guardado: no existe hasta que apretes “Guardar y generar agentes”. Ahí se crean los agentes de Claude Code, Codex, Cursor, OpenCode y Kiro.")}
            </span>
            <Button onClick={save} disabled={saving || !draft.roles.length}>
              <Save aria-hidden /> {tr("Guardar ahora")}
            </Button>
          </section>
        ) : null}

        <ToolLimitsBanner />

        {problems.length ? (
          <section className="rounded border border-danger bg-danger-tint px-4 py-3 text-ui text-danger" role="alert">
            <p className="font-medium">{tr("Hay que corregir esto antes de guardar:")}</p>
            <ul className="mt-1 list-disc pl-5">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[minmax(0,1fr)_380px]">
          {/* Las etapas una debajo de la otra, en el orden del trabajo: con muchos agentes, las columnas angostas dejaban
              una larguísima y las demás vacías */}
          <div className="flex min-w-0 flex-col gap-4">
            {STAGES.map((stage, n) => (
              <StageLane
                key={stage}
                stage={stage}
                step={n + 1}
                draft={draft}
                data={data}
                onAdd={(presetId) => {
                  const p = presetId === "custom" ? customPreset(stage) : (availablePresets(data).find((x) => presetKey(x) === presetId) ?? customPreset(stage));
                  const taken = draft.roles.map((r) => r.id);
                  const role: RoleDraft = roleFromPreset(p, data.available.tools, taken, mcpNames);
                  update((d) => ({ ...d, roles: [...d.roles, role] }));
                  setEditing(role.key);
                }}
                onMove={(key, dir) =>
                  update((d) => {
                    const same = d.roles.filter((r) => r.stage === stage);
                    const i = same.findIndex((r) => r.key === key);
                    const j = i + dir;
                    if (j < 0 || j >= same.length) return d;
                    [same[i], same[j]] = [same[j], same[i]];
                    return { ...d, roles: [...d.roles.filter((r) => r.stage !== stage), ...same] };
                  })
                }
                onEdit={setEditing}
                onPatch={updateRole}
                onDuplicate={(key) => {
                  const src = draft.roles.find((r) => r.key === key);
                  if (!src) return;
                  const copy = duplicateRole(src, draft.roles.map((r) => r.id));
                  update((d) => {
                    const i = d.roles.findIndex((r) => r.key === key);
                    return { ...d, roles: [...d.roles.slice(0, i + 1), copy, ...d.roles.slice(i + 1)] };
                  });
                  setEditing(copy.key);
                  toast.success(tr("Agente duplicado como {id}: cambiale el nombre, el área y las skills", { id: copy.id }));
                }}
                onRemove={(key) =>
                  update((d) => {
                    const gone = d.roles.find((r) => r.key === key)?.id;
                    return {
                      ...d,
                      roles: d.roles
                        .filter((r) => r.key !== key)
                        .map((r) => ({ ...r, returnsTo: r.returnsTo === gone ? null : r.returnsTo, passesTo: r.passesTo === gone ? null : r.passesTo })),
                    };
                  })
                }
              />
            ))}
          </div>

          <aside className="flex flex-col gap-4">
            <McpPanel draft={draft} data={data} update={update} onSecretSaved={markSecretSet} />
            {data.available.packs.length ? <PacksPanel draft={draft} update={update} packs={data.available.packs} /> : null}
            <LimitsPanel draft={draft} update={update} suggestedVerify={data.suggestedVerify} />
          </aside>
        </div>
      </div>

      <RoleSheet
        role={editingRole}
        draft={draft}
        data={data}
        onClose={() => setEditing(null)}
        onChange={(patch) => editingRole && updateRole(editingRole.key, patch)}
      />
    </div>
  );
}

// ─── Etapas y tarjetas ──────────────────────────────────────────────────────

/** Un bloque de la etapa: un rol suelto o un grupo de roles parecidos (redactor-1 … redactor-8). */
type Block = { kind: "one"; role: RoleDraft } | { kind: "group"; family: string; roles: RoleDraft[] };

/** La familia de un rol: su nombre sin el número del final (redactor-3 → redactor). */
const familyOf = (id: string) => id.replace(/[-_ ]?\d+$/, "") || id;

/** Los roles de una etapa en bloques: los de la misma familia (2 o más) van juntos, donde aparece el primero. */
function blocksOf(roles: RoleDraft[]): Block[] {
  const count = new Map<string, number>();
  for (const r of roles) count.set(familyOf(r.id), (count.get(familyOf(r.id)) ?? 0) + 1);
  const out: Block[] = [];
  const groups = new Map<string, Extract<Block, { kind: "group" }>>();
  for (const r of roles) {
    const f = familyOf(r.id);
    if ((count.get(f) ?? 0) < 2) {
      out.push({ kind: "one", role: r });
      continue;
    }
    let g = groups.get(f);
    if (!g) {
      g = { kind: "group", family: f, roles: [] };
      groups.set(f, g);
      out.push(g);
    }
    g.roles.push(r);
  }
  return out;
}

/** Desde cuántos roles un grupo arranca plegado (se ve su resumen; se despliega con un clic). */
const FOLD_FROM = 4;

/** El nombre de un grupo: «redactor» → «Redactor», «dev-backend» → «Dev backend». */
function familyLabel(family: string) {
  const t = family.replace(/[-_]+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function StageLane({
  stage,
  step,
  draft,
  data,
  onAdd,
  onMove,
  onEdit,
  onPatch,
  onRemove,
  onDuplicate,
}: {
  stage: Stage;
  step: number;
  draft: TeamDraft;
  data: TeamEditorData;
  onAdd: (presetId: string) => void;
  onMove: (key: string, dir: -1 | 1) => void;
  onEdit: (key: string) => void;
  onPatch: (key: string, patch: Partial<RoleDraft>) => void;
  onRemove: (key: string) => void;
  onDuplicate: (key: string) => void;
}) {
  const roles = draft.roles.filter((r) => r.stage === stage);
  const presets = availablePresets(data).filter((p) => p.stage === stage);
  // Los grupos que la persona abrió o plegó (los demás siguen la regla de FOLD_FROM)
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const colors = agentColors(draft.roles.map((r) => r.id));
  const card = (r: RoleDraft) => {
    const i = roles.indexOf(r);
    return (
      <li key={r.key} className="min-w-0">
        <RoleCard
          role={r}
          data={data}
          first={i === 0}
          last={i === roles.length - 1}
          onMove={(dir) => onMove(r.key, dir)}
          onEdit={() => onEdit(r.key)}
          onPatch={(patch) => onPatch(r.key, patch)}
          onRemove={() => onRemove(r.key)}
          onDuplicate={() => onDuplicate(r.key)}
          isDev={isDev(draft, r)}
          draft={draft}
        />
      </li>
    );
  };
  const grid = "grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-2";
  const renderBlocks = (list: RoleDraft[]) => {
    const out: React.ReactNode[] = [];
    let singles: RoleDraft[] = [];
    const flush = () => {
      if (!singles.length) return;
      out.push(
        <ol key={`s-${singles[0].key}`} className={grid}>
          {singles.map(card)}
        </ol>,
      );
      singles = [];
    };
    for (const b of blocksOf(list)) {
      if (b.kind === "one") {
        singles.push(b.role);
        continue;
      }
      flush();
      const isOpen = open[b.family] ?? b.roles.length < FOLD_FROM;
      const tools = new Map<ToolId, number>();
      for (const r of b.roles) tools.set(r.tool, (tools.get(r.tool) ?? 0) + 1);
      out.push(
        <div key={`g-${b.family}`} className="rounded border border-line bg-surface-sunk">
          <button
            type="button"
            onClick={() => setOpen((o) => ({ ...o, [b.family]: !isOpen }))}
            aria-expanded={isOpen}
            className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-left hover:bg-surface-hover"
          >
            {isOpen ? <ChevronDown size={14} className="text-ink-muted" aria-hidden /> : <ChevronRight size={14} className="text-ink-muted" aria-hidden />}
            <span className="text-ui font-semibold text-ink">
              {familyLabel(b.family)} <span className="font-normal text-ink-muted">×{b.roles.length}</span>
            </span>
            {/* El resumen del grupo: en qué herramientas corren */}
            <span className="flex flex-wrap items-center gap-2 text-meta text-ink-muted">
              {[...tools].map(([t, k]) => (
                <span key={t} className="inline-flex items-center gap-1">
                  <ToolIcon tool={t} size={12} /> {TOOL_NAMES[t]} ×{k}
                </span>
              ))}
            </span>
            <span className="ml-auto text-meta text-ink-faint">{isOpen ? tr("Plegar") : tr("Ver uno por uno")}</span>
          </button>
          {isOpen ? (
            <ol className={cn(grid, "border-t border-line p-2")}>{b.roles.map(card)}</ol>
          ) : (
            // Plegado: cada uno como una ficha chica (tocándola se edita)
            <ol className="flex flex-wrap gap-1.5 border-t border-line p-2">
              {b.roles.map((r) => (
                <li key={r.key}>
                  <button
                    type="button"
                    onClick={() => onEdit(r.key)}
                    title={r.description || r.id}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded border border-line bg-surface px-2 py-1 text-meta text-ink hover:border-line-strong",
                      !r.enabled && "border-dashed opacity-60",
                    )}
                  >
                    <RoleAvatar roleId={r.id} color={colors.get(r.id)} size={18} />
                    <span className={cn(!r.enabled && "line-through")}>{r.id}</span>
                    <ToolIcon tool={r.tool} size={11} className={data.available.tools[r.tool] ? "" : "opacity-40"} />
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>,
      );
    }
    flush();
    return out;
  };
  // En «Por cada tarea», separados: quienes hacen las tareas y quienes las controlan después
  const doers = stage === "task" ? roles.filter((r) => isDev(draft, r)) : roles;
  const checkers = stage === "task" ? roles.filter((r) => !isDev(draft, r)) : [];
  return (
    <section className="flex min-w-0 flex-col rounded-container border border-line bg-surface">
      <header className="flex flex-wrap items-start gap-x-3 gap-y-2 border-b border-line px-4 py-3">
        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-accent-tint text-meta font-semibold text-accent-text">{step}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold text-ink">
            {STAGE_LABEL[stage].title}{" "}
            <span className="text-meta font-normal text-ink-muted">
              · {roles.length} {roles.length === 1 ? tr("rol") : tr("roles")}
            </span>
          </h2>
          <p className="mt-0.5 text-meta text-ink-muted">{STAGE_LABEL[stage].hint}</p>
        </div>
        <label className="flex w-full items-center gap-2 text-meta text-ink-muted sm:w-64">
          <Plus size={14} aria-hidden />
          <select
            className="h-control min-w-0 flex-1 rounded border border-line-strong bg-surface px-2 text-ui text-ink"
            value=""
            onChange={(e) => {
              if (e.target.value) onAdd(e.target.value);
              e.target.value = "";
            }}
            aria-label={tr("Agregar rol en {title}", { title: STAGE_LABEL[stage].title })}
          >
            <option value="">{tr("Agregar rol…")}</option>
            {presets.map((p) => (
              <option key={presetKey(p)} value={presetKey(p)}>
                {p.label}
              </option>
            ))}
            <option value="custom">{tr("Rol personalizado")}</option>
          </select>
        </label>
      </header>
      <div className="flex flex-col gap-3 p-3">
        {roles.length === 0 ? <p className="px-1 py-2 text-meta text-ink-faint">{tr("Sin roles en esta etapa.")}</p> : null}
        {stage === "task" && doers.length && checkers.length ? (
          <>
            <h3 className="px-1 text-meta font-semibold uppercase tracking-wide text-ink-muted">{tr("Hacen las tareas")}</h3>
            {renderBlocks(doers)}
            <h3 className="px-1 pt-1 text-meta font-semibold uppercase tracking-wide text-ink-muted">{tr("Después revisan cada tarea")}</h3>
            {renderBlocks(checkers)}
          </>
        ) : (
          renderBlocks(roles)
        )}
      </div>
    </section>
  );
}

/** Presets de los agentes instalados (los declara cada agente en su bloque team:). */
function availablePresets(data: TeamEditorData) {
  return data.available.bases.flatMap((b) => b.presets ?? []);
}

function presetKey(p: { base: string; id: string }) {
  return `${p.base}#${p.id}`;
}

/**
 * La tarjeta de un rol: compacta, para que con muchos agentes entren varias por fila. Arriba quién es (y si está
 * activo), su herramienta y modelo a la vista (se eligen sin abrir la ficha), y abajo lo que hereda y las acciones.
 */
function RoleCard({
  role,
  data,
  first,
  last,
  onMove,
  onEdit,
  onPatch,
  onRemove,
  onDuplicate,
  isDev: dev,
  draft,
}: {
  role: RoleDraft;
  draft: TeamDraft;
  data: TeamEditorData;
  first: boolean;
  last: boolean;
  onMove: (dir: -1 | 1) => void;
  onEdit: () => void;
  onPatch: (patch: Partial<RoleDraft>) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  isDev: boolean;
}) {
  const base = data.available.bases.find((b) => b.id === role.base);
  const inherited = role.inherit ? inheritedFor(base, role.area) : null;
  const skills = new Set([...(inherited?.skills ?? []), ...role.skills]);
  const rules = new Set([...(inherited?.rules ?? []), ...role.rules]);
  const installed = data.available.tools[role.tool];
  const backups = backupsOf(draft, role);
  const local = role.model.startsWith("ollama/");
  const backupText = backups.length
    ? `${local ? tr("Si el modelo local no puede") : tr("Si se agota")}: ${backups.map((t) => `${TOOL_NAMES[t]}${data.available.tools[t] ? "" : " " + tr("(no instalado)")}`).join(" → ")}`
    : local
      ? "Modelo local: gratis, no se agota"
      : tr("Si se agota: espera a que se renueve");
  return (
    <article className={cn("flex h-full flex-col rounded border border-line bg-surface p-3 hover:border-line-strong", !role.enabled && "border-dashed opacity-60")}>
      <div className="flex items-start gap-2">
        <button type="button" onClick={onEdit} className="flex min-w-0 flex-1 items-start gap-2 text-left">
          <RoleAvatar roleId={role.id} color={agentColors(draft.roles.map((r) => r.id)).get(role.id)} size={26} className={cn("shrink-0", !role.enabled && "opacity-50")} />
          <span className="min-w-0">
            <span className={cn("block break-words text-[14px] font-semibold leading-5 text-ink", !role.enabled && "line-through")}>{role.id}</span>
            {role.passesTo || role.area ? (
              <span className="mt-0.5 flex flex-wrap gap-1">
                {role.passesTo ? <span className="rounded bg-accent-tint px-1.5 py-0.5 text-[11px] text-accent-text">{tr("pasa a {id}", { id: role.passesTo })}</span> : null}
                {role.area ? <span className="rounded bg-neutral-tint px-1.5 py-0.5 text-[11px] text-ink-muted">{role.area}</span> : null}
              </span>
            ) : null}
          </span>
        </button>
        {/* Desactivar: el rol queda en el equipo (ej. un agente del pack que no vas a usar) pero no trabaja */}
        <label className="flex shrink-0 cursor-pointer items-center gap-1 text-[11px] text-ink-muted" title={tr("Un rol desactivado queda en el equipo pero no trabaja: el recorrido sigue sin él")}>
          <input type="checkbox" checked={role.enabled} onChange={(e) => onPatch({ enabled: e.target.checked })} aria-label={tr("{id} activo", { id: role.id })} />
          {role.enabled ? tr("activo") : tr("apagado")}
        </label>
      </div>
      {role.description ? (
        <p className="mt-1.5 line-clamp-2 text-meta text-ink-muted" title={role.description}>
          {role.description}
        </p>
      ) : null}

      {/* Herramienta y modelo a la vista: se eligen sin abrir la ficha */}
      <div className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5">
        <label htmlFor={`tool-${role.key}`} className="flex items-center gap-1.5 text-meta text-ink-muted">
          <ToolIcon tool={role.tool} size={14} />
          {tr("Corre en")}
        </label>
        <select
          id={`tool-${role.key}`}
          value={role.tool}
          onChange={(e) => onPatch({ tool: e.target.value as ToolId, model: "" })}
          className={cn("h-7 min-w-0 rounded border bg-surface px-1.5 text-meta font-medium text-ink", installed ? "border-line-strong" : "border-danger")}
        >
          <ToolOptions data={data} current={role.tool} />
        </select>
        <label htmlFor={`model-${role.key}`} className="text-meta text-ink-muted">
          {tr("Modelo")}
        </label>
        <ModelPicker id={`model-${role.key}`} tool={role.tool} value={role.model} onChange={(model) => onPatch({ model })} ollamaUrl={draft.ollamaUrl} compact />
        {dev ? (
          <>
            <span className="text-meta text-ink-muted">{tr("A la vez")}</span>
            <div className="inline-flex w-fit items-center rounded border border-line-strong" title={tr("Réplicas: cada una toma una tarea distinta")}>
              <button
                type="button"
                className="grid size-6 place-items-center text-ink-muted hover:bg-surface-hover disabled:opacity-40"
                onClick={() => onPatch({ replicas: Math.max(1, role.replicas - 1) })}
                disabled={role.replicas <= 1}
                aria-label={tr("Una réplica menos de {id}", { id: role.id })}
              >
                <Minus size={12} aria-hidden />
              </button>
              <span className="min-w-6 text-center text-meta font-semibold text-ink" aria-live="polite">
                {role.replicas}
              </span>
              <button
                type="button"
                className="grid size-6 place-items-center text-ink-muted hover:bg-surface-hover disabled:opacity-40"
                onClick={() => onPatch({ replicas: Math.min(8, role.replicas + 1) })}
                disabled={role.replicas >= 8}
                aria-label={tr("Replicar {id}", { id: role.id })}
              >
                <Plus size={12} aria-hidden />
              </button>
            </div>
          </>
        ) : null}
      </div>
      {/* El respaldo en una línea (completo al pasar el mouse) */}
      <p className="mt-1.5 flex min-w-0 items-center gap-1 text-[11px] text-ink-faint" title={backupText}>
        {backups.length ? <span className="shrink-0">{local ? "Si no puede:" : "Si se agota:"}</span> : null}
        {backups.length ? (
          <span className="flex min-w-0 items-center gap-1 truncate">
            {backups.map((t, i) => (
              <span key={t} className="inline-flex shrink-0 items-center gap-1">
                {i > 0 ? <span>→</span> : null}
                <ToolIcon tool={t} size={11} className={data.available.tools[t] ? "" : "opacity-40"} />
                {TOOL_NAMES[t]}
              </span>
            ))}
          </span>
        ) : (
          <span className="truncate">{backupText}</span>
        )}
      </p>
      {!installed ? (
        <div className="mt-1 text-[11px] text-danger">
          {TOOL_NAMES[role.tool]} {tr("no está instalado en esta máquina. Instalalo desde PowerShell:")}
          <code className="mt-0.5 block select-all break-all rounded bg-surface-sunk px-1.5 py-1 font-mono text-ink">{INSTALL[role.tool]}</code>
          <span className="text-ink-faint">{tr("Después reiniciá opensoma")}{role.tool === "cursor" ? " " + tr("y corré una vez: agent login") : ""}.</span>
        </div>
      ) : null}

      {role.mcp.length || role.access === "write" || role.gate || role.returnsTo ? (
        <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
          {role.mcp.map((m) => (
            <span key={m} className="inline-flex items-center gap-1 rounded bg-neutral-tint px-1.5 py-0.5 text-ink-muted">
              <Wrench size={10} aria-hidden /> {m}
            </span>
          ))}
          {role.access === "write" ? <span className="rounded bg-neutral-tint px-1.5 py-0.5 text-ink-muted">{tr("modifica archivos")}</span> : null}
          {role.gate ? (
            <span className="inline-flex items-center gap-1 rounded bg-warn-tint px-1.5 py-0.5 text-warn">
              <PauseCircle size={10} aria-hidden /> {tr("aprobación")}
            </span>
          ) : null}
          {role.returnsTo ? (
            <span className="inline-flex items-center gap-1 rounded bg-accent-tint px-1.5 py-0.5 text-accent-text">
              <CornerDownLeft size={10} aria-hidden /> {tr("devuelve a")} {role.returnsTo === RETURN_TO_DEV ? tr("quien hizo la tarea") : role.returnsTo}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Abajo: lo que hereda (abre la ficha) y las acciones, en fila */}
      <div className="mt-auto flex items-center gap-1 border-t border-line pt-2">
        <button type="button" onClick={onEdit} className="flex min-w-0 flex-1 flex-wrap gap-x-2 text-left text-[11px] text-ink-muted" title={role.base ? `Agente base: ${role.base}` : tr("Sin agente base")}>
          <span>
            {tr("{n, plural, one {# skill} other {# skills}}", { n: skills.size })} · {tr("{n, plural, one {# regla} other {# reglas}}", { n: rules.size })}
          </span>
          {inherited?.pack ? <span className="text-accent-text">{tr("pack")} {inherited.pack}</span> : null}
        </button>
        <Button variant="ghost" size="icon-xs" onClick={() => onMove(-1)} disabled={first} aria-label={tr("Subir")} title={tr("Subir")}>
          <ArrowUp aria-hidden />
        </Button>
        <Button variant="ghost" size="icon-xs" onClick={() => onMove(1)} disabled={last} aria-label={tr("Bajar")} title={tr("Bajar")}>
          <ArrowDown aria-hidden />
        </Button>
        <Button variant="ghost" size="icon-xs" onClick={onEdit} aria-label={tr("Editar")} title={tr("Editar")}>
          <Pencil aria-hidden />
        </Button>
        <Button variant="ghost" size="icon-xs" onClick={onDuplicate} aria-label={tr("Duplicar agente")} title={tr("Duplicar (para especializarlo)")}>
          <Copy aria-hidden />
        </Button>
        <Button variant="ghost" size="icon-xs" onClick={onRemove} aria-label={tr("Quitar")} title={tr("Quitar")}>
          <Trash2 aria-hidden />
        </Button>
      </div>
    </article>
  );
}

// ─── Editor de un rol ───────────────────────────────────────────────────────

/**
 * Todo lo que se puede cambiar de un rol (nombre, qué hace, herramienta y modelo, skills, reglas, integraciones,
 * instrucciones…). Lo usan la ficha de Armar equipo y la ventana «Editar» de cada agente en Equipos.
 */
export function RoleFields({
  role,
  draft,
  data,
  onChange,
  stageField = true,
  beforePrompt,
}: {
  role: RoleDraft;
  draft: TeamDraft;
  data: TeamEditorData;
  onChange: (patch: Partial<RoleDraft>) => void;
  /** Mostrar la etapa (Nuevo agente la elige aparte, con de qué agente parte). */
  stageField?: boolean;
  /** Lo que va antes de las instrucciones propias (la ventana de un agente muestra ahí las de su agente base). */
  beforePrompt?: ReactNode;
}) {
  const base = data.available.bases.find((b) => b.id === role.base);
  const inherited = role.inherit ? inheritedFor(base, role.area) : null;
  const dev = isDev(draft, role);
  const returnTargets = draft.roles.filter((r) => r.stage === "task" && r.key !== role.key && !isDev(draft, r));
  // A quién le puede pasar cada tarea terminada: otro de su etapa
  const passTargets = draft.roles.filter((r) => r.stage === "task" && r.key !== role.key);
  const mcpNames = draft.mcp.map((m) => m.name).filter(Boolean);
  const idTaken = draft.roles.some((r) => r.key !== role.key && r.id === role.id);
  return (
    <div className="flex flex-col gap-5 px-5 py-4">
      {stageField ? (
        // La etapa dice cuándo trabaja: lo que solo tiene sentido en una etapa (a quién pasa la tarea, a quién la
        // devuelve) se limpia al cambiarla
        <Field label={tr("Etapa")} hint={STAGE_LABEL[role.stage].hint}>
          <select
            className="h-control w-full rounded border border-line-strong bg-surface px-2 text-ui text-ink"
            value={role.stage}
            onChange={(e) => {
              const stage = e.target.value as Stage;
              onChange({ stage, passesTo: stage === "task" ? role.passesTo : null, returnsTo: stage === "task" || stage === "publish" ? role.returnsTo : null });
            }}
          >
            {STAGES.map((st) => (
              <option key={st} value={st}>
                {STAGE_LABEL[st].title}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field label={tr("Nombre del rol")} hint={tr("Minúsculas, números y guiones (ej. redactor-1).")} error={idTaken ? tr("Ya hay un rol con ese nombre") : undefined}>
        <Input
          value={role.id}
          onChange={(e) => onChange({ id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })}
        />
      </Field>

      <Field
        label={tr("Área o responsabilidad")}
        hint={dev ? tr("Quien planifica la usa para darle las tareas que le tocan. Ej.: contratos de clientes, notas de prensa, la parte de pagos.") : tr("Qué hace este rol en el equipo.")}
      >
        <Input value={role.description} onChange={(e) => onChange({ description: e.target.value })} placeholder={dev ? tr("ej. contratos de clientes") : ""} />
      </Field>

      <Field
        label={tr("Especialidad (opcional)")}
        hint={tr("Por ejemplo legal, diseño, ventas, backend… Los packs de otra especialidad no le llegan. Vacío: recibe los de todos.")}
      >
        <Input
          list="team-areas"
          value={role.area}
          onChange={(e) => onChange({ area: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
          placeholder={tr("sin especialidad")}
        />
        <datalist id="team-areas">
          {data.available.areas.map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
      </Field>

      {role.stage === "task" ? (
        <Field
          label={tr("Cuando termina una tarea, se la pasa a…")}
          hint={tr("Hace las tareas que le asigna quien planifica. Si alguien tiene que revisarlas o controlarlas después, elegilo acá: le llega cada una que termine.")}
        >
          <select
            className="h-control w-full rounded border border-line-strong bg-surface px-2 text-ui text-ink"
            value={role.passesTo ?? ""}
            onChange={(e) => onChange({ passesTo: e.target.value || null })}
          >
            <option value="">{tr("Nadie: la tarea termina acá")}</option>
            {passTargets.map((r) => (
              <option key={r.key} value={r.id}>
                {r.id}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <Field label={<span className="inline-flex items-center gap-1.5"><ToolIcon tool={role.tool} size={14} /> {tr("Herramienta")}</span>}>
          <select
            className="h-control w-full rounded border border-line-strong bg-surface px-2 text-ui text-ink"
            value={role.tool}
            onChange={(e) => onChange({ tool: e.target.value as ToolId, model: "" })}
          >
            <ToolOptions data={data} current={role.tool} />
          </select>
        </Field>
        <Field label={tr("Modelo")} hint={tr("La lista la da la herramienta instalada. Automático: el que use por defecto.")}>
          <ModelPicker tool={role.tool} value={role.model} onChange={(model) => onChange({ model })} size="md" ollamaUrl={draft.ollamaUrl} />
        </Field>
      </div>

      <Field
        label={role.model.startsWith("ollama/") ? tr("Si el modelo local no logra terminar su parte, sigue con…") : tr("Si {v1} se queda sin uso, el trabajo sigue con…", { v1: TOOL_NAMES[role.tool] })}
        hint={
          role.model.startsWith("ollama/")
            ? tr("Un modelo local no se agota, pero puede no poder con una parte (falla o no contesta con RESULTADO). Ahí el paso pasa a estas herramientas, con su modelo.")
            : tr("Para repartir el uso entre planes: cuando el plan de esta herramienta se agota, el mismo paso sigue en otra, sin perder nada.")
        }
      >
        <select
          className="h-control w-full rounded border border-line-strong bg-surface px-2 text-ui text-ink"
          value={role.fallback ? "custom" : "auto"}
          onChange={(e) =>
            onChange({
              fallback: e.target.value === "auto" ? null : role.model.startsWith("ollama/") ? [] : backupsOf(draft, { ...role, fallback: null }),
            })
          }
        >
          <option value="auto">
            {role.model.startsWith("ollama/")
              ? tr("Con nadie (se reintenta con el modelo local)")
              : draft.failover === "off"
                ? tr("Lo que diga el equipo (esperar)")
                : tr("Cualquier otra instalada (automático)")}
          </option>
          <option value="custom">{tr("Elegir cuáles y en qué orden")}</option>
        </select>
        {role.fallback ? (
          <div className="mt-2 flex flex-col gap-1.5">
            {[...new Set([...verifiedChoices(data), ...experimentalChoices(data), ...role.fallback])]
              .filter((t) => t !== role.tool)
              .map((t) => {
              const i = role.fallback!.indexOf(t);
              return (
                <label key={t} className="flex items-center gap-2 text-ui text-ink">
                  <input
                    type="checkbox"
                    checked={i !== -1}
                    onChange={(e) =>
                      onChange({ fallback: e.target.checked ? [...role.fallback!, t] : role.fallback!.filter((x) => x !== t) })
                    }
                  />
                  {i !== -1 ? <span className="text-meta text-accent-text">{i + 1}.</span> : null}
                  {TOOL_NAMES[t]}
                  {data.available.tools[t] ? "" : <span className="text-meta text-ink-faint">{tr("(no instalado)")}</span>}
                </label>
              );
            })}
            {!role.fallback.length ? <span className="text-meta text-warn">{tr("Sin respaldo: si se agota, espera a que se renueve.")}</span> : null}
          </div>
        ) : null}
      </Field>

      <Field
        label={tr("Puede hacerle preguntas a…")}
        hint={tr("Si necesita una definición para seguir, le pregunta a otro agente, que responde en solo lectura viendo lo que lleva hecho.")}
      >
        <select
          className="h-control w-full rounded border border-line-strong bg-surface px-2 text-ui text-ink"
          value={role.consult ? "custom" : "auto"}
          onChange={(e) => onChange({ consult: e.target.value === "auto" ? null : defaultConsult(draft, role) })}
        >
          <option value="auto">{tr("Automático: planificación")}{role.stage === "task" ? " " + tr("y compañeros de su etapa") : ""}</option>
          <option value="custom">{tr("Elegir a quiénes")}</option>
        </select>
        {role.consult ? (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5">
            {draft.roles
              .filter((r) => r.key !== role.key)
              .map((r) => (
                <label key={r.key} className="flex items-center gap-1.5 text-ui text-ink">
                  <input
                    type="checkbox"
                    checked={role.consult!.includes(r.id)}
                    onChange={(e) =>
                      onChange({ consult: e.target.checked ? [...role.consult!, r.id] : role.consult!.filter((x) => x !== r.id) })
                    }
                  />
                  {r.id}
                </label>
              ))}
            {!role.consult.length ? <span className="text-meta text-ink-faint">{tr("No le pregunta a nadie: decide solo.")}</span> : null}
          </div>
        ) : null}
      </Field>

      <Field label={tr("Agente base del framework")} hint={tr("Hereda su forma de trabajar y lo que tu training pack le asigna.")}>
        <select
          className="h-control w-full rounded border border-line-strong bg-surface px-2 text-ui text-ink"
          value={role.base}
          onChange={(e) => onChange({ base: e.target.value })}
        >
          <option value="">{tr("Ninguno (solo mis instrucciones)")}</option>
          {data.available.bases.map((b) => (
            <option key={b.id} value={b.id}>
              {b.id}
              {b.binding?.pack ? " " + tr("· pack {pack}", { pack: b.binding.pack }) : ""}
            </option>
          ))}
        </select>
      </Field>

      {base?.binding || inherited ? (
        <div className="rounded border border-line bg-surface-sunk p-3">
          <label className="flex items-center gap-2 text-ui text-ink">
            <input type="checkbox" checked={role.inherit} onChange={(e) => onChange({ inherit: e.target.checked })} />
            {tr("Heredar de los packs")} <strong>{(inherited ?? base?.binding)?.pack}</strong>
            {role.area ? <span className="text-ink-muted"> {tr("(especialidad")} {role.area})</span> : null}
          </label>
          {inherited ? (
            <div className="mt-2 flex flex-col gap-1 text-meta text-ink-muted">
              <span>{tr("skills:")} {inherited.skills.join(", ") || "—"}</span>
              <span>{tr("rules:")} {inherited.rules.map((r) => r.replace(/\.md$/, "")).join(", ") || "—"}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      <ChipMultiSelect
        id="role-skills"
        label={tr("Skills adicionales")}
        options={data.available.skills}
        value={role.skills}
        onChange={(skills) => onChange({ skills })}
        emptyHint={inherited ? tr("Solo las heredadas del pack") : tr("Ninguna")}
      />
      <ChipMultiSelect
        id="role-rules"
        label={tr("Rules adicionales")}
        options={data.available.rules}
        value={role.rules}
        onChange={(rules) => onChange({ rules })}
        emptyHint={tr("Las del framework (core…) se aplican siempre")}
      />
      <ChipMultiSelect
        id="role-templates"
        label={tr("Plantillas adicionales")}
        options={data.available.templates.map((t) => t.id)}
        value={role.templates}
        onChange={(templates) => onChange({ templates })}
        emptyHint={
          data.effective[role.id]?.templates.length
            ? tr("Ya recibe: {v1} (por su base o sus skills)", { v1: data.effective[role.id].templates.join(", ") })
            : data.available.templates.length
              ? tr("Ninguna")
              : tr("Todavía no hay plantillas: crealas en la sección Plantillas")
        }
      />

      <Field label={tr("Integraciones (MCP)")} hint={mcpNames.length ? tr("Qué puede usar este agente.") : tr("Agregá integraciones (ej. Notion) en el panel de la derecha.")}>
        <div className="flex flex-wrap gap-3">
          {mcpNames.map((m) => (
            <label key={m} className="flex items-center gap-1.5 text-ui text-ink">
              <input
                type="checkbox"
                checked={role.mcp.includes(m)}
                onChange={(e) => onChange({ mcp: e.target.checked ? [...role.mcp, m] : role.mcp.filter((x) => x !== m) })}
              />
              <IntegrationIcon name={m} size={18} />
              {m}
            </label>
          ))}
        </div>
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label={tr("Acceso a archivos")}>
          <select
            className="h-control w-full rounded border border-line-strong bg-surface px-2 text-ui text-ink"
            value={role.access}
            onChange={(e) => onChange({ access: e.target.value as RoleDraft["access"] })}
          >
            <option value="write">{tr("Puede modificar archivos")}</option>
            <option value="read-only">{tr("Solo lectura")}</option>
          </select>
        </Field>
        {role.stage === "task" ? (
          <Field label={tr("Trabajando a la vez")} hint={tr("Copias de este agente trabajando a la vez: cada una toma una tarea distinta.")}>
            <Input
              type="number"
              min={1}
              max={8}
              value={role.replicas}
              onChange={(e) => onChange({ replicas: Math.min(8, Math.max(1, Number(e.target.value) || 1)) })}
            />
          </Field>
        ) : null}
      </div>

      <label className="flex items-start gap-2 text-ui text-ink">
        <input type="checkbox" className="mt-1" checked={role.gate} onChange={(e) => onChange({ gate: e.target.checked })} />
        <span>
          {tr("Pedir mi aprobación cuando este rol termine")}
          <span className="block text-meta text-ink-faint">{tr("El equipo se frena hasta que apruebes o pidas cambios.")}</span>
        </span>
      </label>

      {(role.stage === "task" && !dev) || role.stage === "publish" ? (
        <Field label={tr("Si encuentra problemas, devuelve el trabajo a…")} hint={tr("Ej.: quien revisa le devuelve el trabajo a quien lo hizo, con la lista de correcciones.")}>
          <select
            className="h-control w-full rounded border border-line-strong bg-surface px-2 text-ui text-ink"
            value={role.returnsTo ?? ""}
            onChange={(e) => onChange({ returnsTo: e.target.value || null })}
          >
            <option value="">{tr("No devuelve")}</option>
            <option value={RETURN_TO_DEV}>{tr("A quien hizo la tarea")}</option>
            {returnTargets.map((r) => (
              <option key={r.key} value={r.id}>
                {r.id}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      {beforePrompt}

      <Field label={tr("Instrucciones propias del rol (opcional)")} hint={tr("Se suman a las del agente base. Ej.: respetá siempre el formato de la empresa.")}>
        <Textarea rows={5} value={role.prompt} onChange={(e) => onChange({ prompt: e.target.value })} />
      </Field>

      {data.effective[role.id]?.missing.length ? (
        <div className="rounded border border-warn bg-warn-tint p-3 text-meta text-warn">
          {data.effective[role.id].missing.map((m) => (
            <div key={m}>{m}</div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function RoleSheet({
  role,
  draft,
  data,
  onClose,
  onChange,
}: {
  role: RoleDraft | null;
  draft: TeamDraft;
  data: TeamEditorData;
  onClose: () => void;
  onChange: (patch: Partial<RoleDraft>) => void;
}) {
  return (
    <Sheet open={Boolean(role)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="gap-0 overflow-y-auto overflow-x-hidden border-line bg-popover p-0 data-[side=right]:w-full data-[side=right]:max-w-[560px] data-[side=right]:sm:max-w-[560px]"
      >
        {role ? (
          <>
            <SheetHeader className="border-b border-line px-5 py-4">
              <SheetTitle className="text-[17px] text-ink">{tr("Rol:")} {role.id}</SheetTitle>
              <SheetDescription className="text-ui text-ink-muted">{STAGE_LABEL[role.stage].title} · {STAGE_LABEL[role.stage].hint}</SheetDescription>
            </SheetHeader>
            <RoleFields role={role} draft={draft} data={data} onChange={onChange} />
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

const FAILOVER_ORDER: ToolId[] = ["claude-code", "codex", "cursor", "opencode", "kiro", "copilot"];

/** Herramientas de respaldo de un rol si la suya se queda sin uso (mismo criterio que el orquestador). */
function backupsOf(draft: TeamDraft, role: RoleDraft): ToolId[] {
  // Modelo local: no se agota; su respaldo (si lo eligió) es para cuando el modelo no logra terminar su parte
  if (role.model.startsWith("ollama/")) return (role.fallback ?? []).filter((t) => t !== role.tool);
  if (role.fallback) return role.fallback.filter((t) => t !== role.tool);
  return draft.failover === "off" ? [] : FAILOVER_ORDER.filter((t) => t !== role.tool);
}

/** A quién consulta un rol por defecto (mismo criterio que el orquestador). */
function defaultConsult(draft: TeamDraft, role: RoleDraft): string[] {
  const plan = draft.roles.filter((r) => r.stage === "plan");
  const i = plan.findIndex((r) => r.key === role.key);
  if (i !== -1) return plan.slice(0, i).map((r) => r.id);
  const peers = role.stage === "task" ? draft.roles.filter((r) => r.stage === "task" && r.key !== role.key) : [];
  return [...plan, ...peers].map((r) => r.id);
}

/** Lo que un rol hereda de los packs según su agente base y su especialidad. */
function inheritedFor(base: TeamEditorData["available"]["bases"][number] | undefined, area: string) {
  if (!base) return null;
  return area ? (base.byArea[area] ?? null) : base.binding;
}

/** Borrador a partir de un equipo que trae un pack (biblioteca de opensoma: teams/). */
function draftFromPackTeam(data: TeamEditorData, id: string): TeamDraft | null {
  const t = data.available.packTeams.find((x) => x.id === id);
  if (!t?.team) return null;
  const roles = t.team.roles ?? {};
  const stages = Object.fromEntries(Object.entries(roles).map(([k, r]) => [k, r.stage ?? "task"])) as Record<string, Stage>;
  return draftFromEditor({ ...data, team: t.team, order: Object.keys(roles), stages }, t.name);
}

/** De quiénes recibe cada tarea terminada un rol de «Por cada tarea» (los que se la pasan). */
function receivesFrom(draft: TeamDraft, role: RoleDraft): string[] {
  if (role.stage !== "task") return [];
  return draft.roles.filter((r) => r.stage === "task" && r.key !== role.key && r.passesTo === role.id).map((r) => r.id);
}

/** Arranca las tareas: es de «Por cada tarea» y nadie le pasa las suyas (hace las que le asigna la planificación). */
function isDev(draft: TeamDraft, role: RoleDraft) {
  return role.stage === "task" && !receivesFrom(draft, role).length;
}

/** Cuántos agentes hay y cuántos pueden trabajar a la vez. */
function TeamSummary({ draft }: { draft: TeamDraft }) {
  const devs = draft.roles.filter((r) => isDev(draft, r));
  const replicas = devs.reduce((n, r) => n + r.replicas, 0);
  const cap = Number(draft.maxParallel) || 1;
  const atOnce = Math.max(1, Math.min(cap, replicas));
  return (
    <div className="flex flex-col gap-1 text-meta text-ink-muted">
      <span>
        {draft.roles.length} {tr("roles ·")} {tr("{n, plural, one {# hace tareas} other {# hacen tareas}}", { n: devs.length })} · {tr("{n, plural, one {# réplica} other {# réplicas}}", { n: replicas })}
      </span>
      <span className={atOnce > 1 ? "text-accent-text" : "text-ink-faint"}>
        {atOnce > 1 ? tr("Hasta {atOnce} tareas a la vez", { atOnce }) : tr("Una tarea por vez, directo en el proyecto")}
        {replicas > cap ? " " + tr("(tope {cap})", { cap }) : ""}
      </span>
    </div>
  );
}

function Field({ label, hint, error, children }: { label: React.ReactNode; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-ui font-medium text-ink">{label}</Label>
      {children}
      {error ? <span className="text-meta text-danger">{error}</span> : hint ? <span className="text-meta text-ink-faint">{hint}</span> : null}
    </div>
  );
}

// ─── Herramientas externas y secretos ───────────────────────────────────────

function McpPanel({
  draft,
  data,
  update,
  onSecretSaved,
}: {
  draft: TeamDraft;
  data: TeamEditorData;
  update: (fn: (d: TeamDraft) => TeamDraft) => void;
  onSecretSaved: (name: string) => Promise<void>;
}) {
  const setMcp = (key: string, patch: Partial<McpDraft>) =>
    update((d) => ({ ...d, mcp: d.mcp.map((m) => (m.key === key ? { ...m, ...patch } : m)) }));
  const hasNotion = draft.mcp.some((m) => m.name === "notion");

  // Secretos referenciados en lo que se está editando (aunque no se haya guardado)
  const referenced = useMemo(() => {
    const names = new Set<string>();
    for (const m of draft.mcp) for (const e of m.env) for (const x of e.v.matchAll(/\$\{([A-Z0-9_]+)\}/gi)) names.add(x[1]);
    return [...names];
  }, [draft.mcp]);
  const isSet = (n: string) => data.secrets.find((s) => s.name === n)?.set ?? false;

  return (
    <section className="rounded-container border border-line bg-surface">
      <header className="border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Integraciones")}</h2>
        <p className="mt-0.5 text-meta text-ink-muted">
          {tr("Servidores MCP que podés asignar a cada rol. Para el catálogo, credenciales y prueba de conexión usá")}{" "}
          <Link href="/integrations" className="text-accent hover:underline">
            {tr("Integraciones")}
          </Link>
          .
        </p>
      </header>
      <div className="flex flex-col gap-3 p-4">
        {draft.mcp.map((m) => (
          <div key={m.key} className="flex flex-col gap-2 rounded border border-line p-3">
            <div className="flex items-center gap-2">
              <Input value={m.name} onChange={(e) => setMcp(m.key, { name: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") })} className="w-32 font-mono" aria-label={tr("Nombre")} />
              <select
                className="h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink"
                value={m.kind}
                onChange={(e) => setMcp(m.key, { kind: e.target.value as McpDraft["kind"] })}
                aria-label={tr("Tipo")}
              >
                <option value="command">{tr("Local (comando)")}</option>
                <option value="url">{tr("Remoto con token")}</option>
                <option value="oauth">{tr("Remoto con login (OAuth)")}</option>
              </select>
              <Button
                variant="ghost"
                size="icon-xs"
                className="ml-auto"
                aria-label={tr("Quitar integración")}
                onClick={() =>
                  update((d) => ({
                    ...d,
                    mcp: d.mcp.filter((x) => x.key !== m.key),
                    roles: d.roles.map((r) => ({ ...r, mcp: r.mcp.filter((x) => x !== m.name) })),
                  }))
                }
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
            {m.kind === "command" ? (
              <div className="flex gap-2">
                <Input value={m.command} onChange={(e) => setMcp(m.key, { command: e.target.value })} className="w-24 font-mono" placeholder={tr("npx")} aria-label={tr("Comando")} />
                <Input value={m.args} onChange={(e) => setMcp(m.key, { args: e.target.value })} className="font-mono" placeholder={tr("-y @paquete/mcp")} aria-label={tr("Argumentos")} />
              </div>
            ) : (
              <Input value={m.url} onChange={(e) => setMcp(m.key, { url: e.target.value })} className="font-mono" placeholder="https://…/mcp" aria-label={"URL"} />
            )}
            {m.env.map((e, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  value={e.k}
                  onChange={(ev) => setMcp(m.key, { env: m.env.map((x, j) => (j === i ? { ...x, k: ev.target.value } : x)) })}
                  className="w-40 font-mono"
                  placeholder={"VARIABLE"}
                  aria-label={tr("Variable")}
                />
                <Input
                  value={e.v}
                  onChange={(ev) => setMcp(m.key, { env: m.env.map((x, j) => (j === i ? { ...x, v: ev.target.value } : x)) })}
                  className="font-mono"
                  placeholder="${SECRETO}"
                  aria-label={tr("Valor")}
                />
              </div>
            ))}
            <button
              type="button"
              className="self-start text-meta text-accent hover:underline"
              onClick={() => setMcp(m.key, { env: [...m.env, { k: "", v: "" }] })}
            >
              {tr("+ variable")} {m.kind === "url" ? tr("de encabezado") : tr("de entorno")}
            </button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {!hasNotion ? (
            <Button variant="secondary" size="sm" onClick={() => update((d) => ({ ...d, mcp: [...d.mcp, { key: newKey(), ...NOTION_MCP }] }))}>
              <Plus aria-hidden /> {tr("Notion")}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => update((d) => ({ ...d, mcp: [...d.mcp, { key: newKey(), name: "", kind: "command", command: "npx", args: "", url: "", env: [] }] }))}
          >
            <Plus aria-hidden /> {tr("Otra herramienta")}
          </Button>
        </div>

        {referenced.length ? (
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <h3 className="flex items-center gap-1.5 text-ui font-medium text-ink">
              <KeyRound size={14} aria-hidden /> {tr("Secretos")}
            </h3>
            <p className="text-meta text-ink-faint">{tr("Se guardan en .opensoma/.env del proyecto (no se sube a git) y nunca se muestran.")}</p>
            {referenced.map((n) => (
              <SecretRow key={n} name={n} set={isSet(n)} onSaved={onSecretSaved} />
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** Una clave para cargar. Con `label`, el nombre va arriba del campo (para columnas angostas). */
export function SecretRow({ name, set, onSaved, label }: { name: string; set: boolean; onSaved: (name: string) => Promise<void>; label?: string }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className={label ? "flex flex-wrap items-center gap-2" : "flex items-center gap-2"}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await saveSecret(name, value);
          setValue("");
          toast.success(tr("{name} guardado", { name }));
          await onSaved(name);
        } catch (err) {
          toast.error(err instanceof Error ? err.message : String(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      {label ? (
        <span className="flex w-full items-center gap-1.5 text-ui text-ink">
          {label} <span className="font-mono text-meta text-ink-faint">{name}</span>
          {set ? <CheckCircle2 size={14} className="shrink-0 text-ok" aria-label={tr("configurado")} /> : null}
        </span>
      ) : (
        <>
          <span className="w-36 shrink-0 font-mono text-meta text-ink">{name}</span>
          {set ? <CheckCircle2 size={14} className="shrink-0 text-ok" aria-label={tr("configurado")} /> : null}
        </>
      )}
      <Input
        type="password"
        autoComplete="off"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={set ? tr("configurado · reemplazar") : tr("pegá el valor")}
        className="min-w-0 flex-1"
        aria-label={tr("Valor de {name}", { name })}
      />
      <Button type="submit" size="sm" variant="secondary" disabled={busy || !value.trim()}>
        {tr("Guardar")}
      </Button>
    </form>
  );
}

// ─── Verificación y límites ─────────────────────────────────────────────────

/**
 * De qué packs toma este equipo sus agentes base, skills, reglas y plantillas. Con varios packs instalados (el de
 * backend y el de front, uno legal y uno de marketing), cada equipo usa los suyos y no se mezclan.
 */
function PacksPanel({ draft, update, packs }: { draft: TeamDraft; update: (fn: (d: TeamDraft) => TeamDraft) => void; packs: { name: string; area: string | null }[] }) {
  const chosen = draft.packs ?? [];
  const toggle = (name: string) =>
    update((d) => {
      const cur = d.packs ?? [];
      const next = cur.includes(name) ? cur.filter((p) => p !== name) : [...cur, name];
      return { ...d, packs: next.length ? next : null };
    });
  return (
    <section className="rounded-container border border-line bg-surface">
      <header className="border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Packs de este equipo")}</h2>
      </header>
      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap gap-2">
          {packs.map((p) => (
            <label
              key={p.name}
              className={cn(
                "inline-flex cursor-pointer items-center gap-2 rounded border px-2.5 py-1.5 text-ui",
                chosen.includes(p.name) ? "border-accent bg-accent-tint text-ink" : "border-line-strong text-ink-muted hover:text-ink",
              )}
            >
              <input type="checkbox" checked={chosen.includes(p.name)} onChange={() => toggle(p.name)} />
              {p.name}
              {p.area ? <span className="text-meta text-ink-faint">{p.area}</span> : null}
            </label>
          ))}
        </div>
        <p className="text-meta text-ink-muted">
          {chosen.length
            ? tr("Los roles reciben agentes base, skills, reglas y plantillas solo de {v1} (y lo que creaste a mano).", { v1: chosen.join(", ") })
            : tr("Sin elegir: los roles reciben lo de todos los packs instalados. Elegí los de este equipo para que no se mezclen con los de otros equipos.")}
        </p>
      </div>
    </section>
  );
}

function LimitsPanel({
  draft,
  update,
  suggestedVerify,
}: {
  draft: TeamDraft;
  update: (fn: (d: TeamDraft) => TeamDraft) => void;
  suggestedVerify: string;
}) {
  return (
    <section className="rounded-container border border-line bg-surface">
      <header className="border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-semibold text-ink">{tr("Calidad y límites")}</h2>
      </header>
      <div className="flex flex-col gap-4 p-4">
        <Field
          label={tr("Comando que prueba el proyecto")}
          hint={tr("Se corre al integrar cada tarea (si falla, vuelve a quien la hizo con el error) y antes de la entrega.")}
        >
          <Input
            value={draft.verify}
            onChange={(e) => update((d) => ({ ...d, verify: e.target.value }))}
            className="font-mono"
            placeholder={suggestedVerify || "mvn -q -B test"}
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={tr("Intentos")}>
            <Input value={draft.maxAttempts} onChange={(e) => update((d) => ({ ...d, maxAttempts: e.target.value }))} inputMode="numeric" />
          </Field>
          <Field label={tr("Máx. a la vez")}>
            <Input value={draft.maxParallel} onChange={(e) => update((d) => ({ ...d, maxParallel: e.target.value }))} inputMode="numeric" />
          </Field>
        </div>
        <Field
          label={tr("Máx. pasos por sesión")}
          hint={tr("El freno de la sesión: si se alcanza, se detiene para no seguir sin fin (después se puede retomar). Una sesión mediana usa unos 40.")}
        >
          <Input value={draft.maxSteps} onChange={(e) => update((d) => ({ ...d, maxSteps: e.target.value }))} inputMode="numeric" className="w-28" />
        </Field>
        <Field
          label={tr("Minutos sin actividad")}
          hint={tr("Si un agente pasa este tiempo sin hacer nada (se colgó), se corta y el paso sigue con la herramienta de respaldo del rol. Dejá margen para los comandos largos, como los tests del proyecto.")}
        >
          <Input value={draft.idleMinutes} onChange={(e) => update((d) => ({ ...d, idleMinutes: e.target.value }))} inputMode="numeric" className="w-28" />
        </Field>
        <Field
          label={tr("Minutos máximos por paso")}
          hint={tr("Si un agente sigue trabajando pero no termina (da vueltas), pasado este tiempo se corta y el paso sigue con otra herramienta del rol, sin reintentar con la misma. Vacío: 30 min para los que trabajan las tareas y 15 para el resto.")}
        >
          <Input value={draft.stepMinutes} onChange={(e) => update((d) => ({ ...d, stepMinutes: e.target.value }))} inputMode="numeric" placeholder="30 / 15" className="w-28" />
        </Field>
        <Field
          label={tr("Ollama (modelos locales, gratis)")}
          hint={tr("Dónde corre Ollama: esta PC (http://localhost:11434) o un servidor del equipo con placa de video. Sus modelos aparecen en el selector de OpenCode, Codex y Claude Code como Locales. El de acá es el que usan los agentes con modelo ollama a secas.")}
        >
          <div className="grid grid-cols-[minmax(0,1fr)_140px] gap-2">
            <Input
              value={draft.ollamaUrl}
              onChange={(e) => update((d) => ({ ...d, ollamaUrl: e.target.value.trim() }))}
              placeholder="http://localhost:11434"
              className="font-mono"
              aria-label={tr("Dirección de Ollama")}
            />
            <Input
              value={draft.ollamaModel}
              onChange={(e) => update((d) => ({ ...d, ollamaModel: e.target.value.trim() }))}
              placeholder="qwen3:8b"
              className="font-mono"
              aria-label={tr("Modelo de Ollama por defecto")}
            />
          </div>
          <OllamaModelsButton url={draft.ollamaUrl} />
        </Field>
        <Field
          label={tr("Si un plan se queda sin uso")}
          hint={tr("Planes con límite de uso (Claude Pro, Cursor Pro, ChatGPT Plus…): en vez de trabarse, el paso sigue con otra herramienta instalada en esta PC.")}
        >
          <select
            className="h-control w-full rounded border border-line-strong bg-surface px-2 text-ui text-ink"
            value={draft.failover}
            onChange={(e) => update((d) => ({ ...d, failover: e.target.value as TeamDraft["failover"] }))}
          >
            <option value="auto">{tr("Seguir con otra herramienta instalada (recomendado)")}</option>
            <option value="off">{tr("Esperar a que se renueve")}</option>
          </select>
        </Field>
        <p className={cn("text-meta", draft.verify.trim() ? "text-ink-faint" : "text-warn")}>
          {draft.verify.trim()
            ? tr("Tope: la sesión se frena si supera ese gasto. Intentos: vueltas máximas por tarea antes de bloquearla. Máx. a la vez: tope de agentes haciendo tareas al mismo tiempo.")
            : tr("Sin comando de pruebas el equipo no puede garantizar que la entrega funcione.")}
        </p>
      </div>
    </section>
  );
}
