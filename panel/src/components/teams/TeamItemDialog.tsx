"use client";

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileCode2, FilePlus2, FileText, Puzzle, Save, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Pager, usePaged } from "@/components/ui/pager";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { TeamSaveError, deleteLibraryItem, getLibraryItem, saveLibraryItem, saveTeam } from "@/lib/api/team";
import { headDescription, joinDoc, slug, splitDoc } from "@/lib/md-doc";
import { SKILL_FILES_MAX, SKILL_TEXT_FILE, type SkillFile, type SkillFileProblem, cleanRel, skillFileProblem } from "@/lib/skill-files";
import { type RoleDraft, draftFromEditor, draftToYaml } from "@/lib/team-draft";
import type { TeamEditorData } from "@/types/team";
import { tr } from "@/i18n/text";

export type ItemKind = "skill" | "rule" | "template";
/** Qué se está abriendo: una skill, regla o plantilla del equipo, o una nueva (`id` null). */
export type ItemRef = { kind: ItemKind; id: string | null };

type Template = { id: string; name: string; type: string; step: string; description: string; placeholders: string[]; skills: string[]; agents: string[]; content: string };

const KIND = {
  skill: {
    icon: Puzzle,
    one: () => tr("skill"),
    fresh: () => tr("Nueva skill"),
    hint: () => tr("Una skill explica cómo hacer un tipo de trabajo: los pasos, qué mirar y qué entregar."),
    field: "skills" as const,
  },
  rule: {
    icon: FileText,
    one: () => tr("regla"),
    fresh: () => tr("Nueva regla"),
    hint: () => tr("Una regla dice algo que siempre se cumple: un límite, un formato, lo que no se hace."),
    field: "rules" as const,
  },
  template: {
    icon: FileCode2,
    one: () => tr("plantilla"),
    fresh: () => tr("Nueva plantilla"),
    hint: () => tr("Una plantilla es un documento modelo que el agente completa (un informe, un acta, una especificación)."),
    field: "templates" as const,
  },
};

/** Cómo figura en la lista de un agente (las reglas llevan `.md`). */
const refOf = (kind: ItemKind, id: string) => (kind === "rule" ? `${id.replace(/\.md$/i, "")}.md` : id);
const starter = (kind: ItemKind, title: string) =>
  kind === "skill"
    ? `# ${title}\n\n## Antes de empezar\n\n1. …\n\n## Qué hacer\n\n1. …\n\n## Qué se entrega\n\n- …\n`
    : kind === "rule"
      ? `# ${title}\n\n- …\n`
      : `# ${title}\n\n…\n`;

async function listTemplates(): Promise<Template[]> {
  const res = await fetch("/api/templates");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data?.message === "string" ? data.message : tr("No se pudo completar la operación"));
  return (data.templates ?? []) as Template[];
}

/**
 * **Una skill, una regla o una plantilla del equipo**, en una ventana: a la izquierda qué es y su contenido, y a la
 * derecha **qué agentes la usan** (se marcan ahí mismo). Se guarda todo junto con «Guardar»: el contenido y la lista de
 * cada agente. Con `id` null crea una nueva.
 */
export function TeamItemDialog({ data, item, onClose, onSaved }: { data: TeamEditorData; item: ItemRef | null; onClose: () => void; onSaved: () => void }) {
  return (
    <Dialog open={Boolean(item)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] w-[min(1080px,calc(100vw-2rem))] max-w-none gap-0 overflow-hidden p-0 sm:max-w-none">
        {item ? <Loader key={`${item.kind}:${item.id ?? ""}`} data={data} item={item} onClose={onClose} onSaved={onSaved} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Loader({ data, item, onClose, onSaved }: { data: TeamEditorData; item: ItemRef; onClose: () => void; onSaved: () => void }) {
  const { kind, id } = item;
  const file = useQuery({ queryKey: ["team-item", kind, id], queryFn: () => getLibraryItem(kind as "skill" | "rule", id!), enabled: Boolean(id) && kind !== "template", staleTime: 0 });
  const templates = useQuery({ queryKey: ["team-item", "templates"], queryFn: listTemplates, enabled: kind === "template", staleTime: 0 });
  const loading = kind === "template" ? templates.isLoading : Boolean(id) && file.isLoading;
  if (loading) {
    return (
      <div className="flex flex-col gap-3 p-6">
        <DialogTitle className="sr-only">{id ?? KIND[kind].fresh()}</DialogTitle>
        <Skeleton className="h-8 w-1/2 bg-surface-sunk" />
        <Skeleton className="h-64 bg-surface-sunk" />
      </div>
    );
  }
  if (id && kind !== "template" && (file.isError || !file.data)) {
    return (
      <div className="p-6">
        <DialogTitle className="text-[17px] text-ink">{id}</DialogTitle>
        <p className="mt-2 text-ui text-danger">{file.error instanceof Error ? file.error.message : tr("No se pudo abrir. Reintentar")}</p>
      </div>
    );
  }
  const template = kind === "template" && id ? (templates.data?.find((t) => t.id === id) ?? null) : null;
  return <Form data={data} kind={kind} id={id} content={file.data?.content ?? ""} extras={file.data?.files ?? []} template={template} onClose={onClose} onSaved={onSaved} />;
}

function Form({ data, kind, id, content, extras, template, onClose, onSaved }: { data: TeamEditorData; kind: ItemKind; id: string | null; content: string; extras: SkillFile[]; template: Template | null; onClose: () => void; onSaved: () => void }) {
  const qc = useQueryClient();
  const meta = KIND[kind];
  const Icon = meta.icon;
  const creating = id === null;
  // Una plantilla que vino con un equipo importado y no está en lo común: se ve quién la usa, su texto todavía no se edita acá
  const fixed = kind === "template" && !creating && !template;
  const [draft] = useState(() => draftFromEditor(data, data.projectName));
  const [start] = useState(() => (kind === "skill" ? splitDoc(content) : { head: "", body: kind === "template" ? (template?.content ?? "") : content }));
  const startDescription = kind === "skill" ? headDescription(start.head) : kind === "template" ? (template?.description ?? "") : "";
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState(startDescription);
  const [body, setBody] = useState<string | null>(creating ? null : start.body);
  const name = creating ? slug(title) : id!;
  const ref = refOf(kind, name);
  const usedAtStart = (r: RoleDraft) => !creating && r[meta.field].includes(refOf(kind, id!));
  const [users, setUsers] = useState<Set<string>>(() => new Set((draft?.roles ?? []).filter(usedAtStart).map((r) => r.key)));
  const [saving, setSaving] = useState(false);
  // Los demás archivos de la skill (references/, assets/, scripts/): se guardan junto con ella
  const [files, setFiles] = useState<SkillFile[]>(extras);
  if (!draft) return <p className="p-6 text-ui text-danger">{tr("Primero armá el equipo.")}</p>;
  const cleanFiles = files.map((f) => ({ rel: cleanRel(f.rel), content: f.content }));
  const filesChanged = kind === "skill" && JSON.stringify(cleanFiles) !== JSON.stringify(extras);
  const filesOk = !files.some((f, i) => fileProblem(files, i));

  const existing = kind === "skill" ? data.available.skills : kind === "rule" ? data.available.rules.map((r) => r.replace(/\.md$/i, "")) : data.available.templates.map((t) => t.id);
  const taken = creating && existing.includes(name);
  const text = body ?? starter(kind, title.trim() || meta.fresh());
  const contentChanged = !fixed && (creating || filesChanged || description.trim() !== startDescription || text.trim() !== start.body.trim());
  const usersChanged = draft.roles.some((r) => users.has(r.key) !== usedAtStart(r));
  const ok = Boolean(name) && !taken && (fixed || Boolean(text.trim())) && filesOk;

  const withUsers = (set: Set<string>) =>
    draft.roles.map((r) => {
      const list = r[meta.field].filter((x) => x !== ref);
      return { ...r, [meta.field]: set.has(r.key) ? [...list, ref] : list };
    });

  async function saveContent() {
    if (kind === "template") {
      const res = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(template ?? {}), id: name, name: template?.name ?? (title.trim() || name), description: description.trim(), content: text }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof out?.message === "string" ? out.message : tr("No se pudo guardar. Reintentar"));
      return;
    }
    const head = creating && kind === "skill" ? `name: ${name}` : start.head;
    await saveLibraryItem(kind, name, kind === "skill" ? joinDoc(head, description.trim(), text) : `${text.trim()}\n`, creating, kind === "skill" && (creating || filesChanged) ? cleanFiles : undefined);
  }

  async function save() {
    setSaving(true);
    try {
      if (contentChanged) await saveContent();
      if (usersChanged) await saveTeam(draftToYaml({ ...draft!, roles: withUsers(users) }));
      qc.invalidateQueries({ queryKey: ["team-item"] });
      toast.success(creating ? tr("{name} se sumó al equipo", { name }) : tr("{name} guardada", { name }));
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof TeamSaveError && err.problems.length ? err.problems.join(" · ") : err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm(tr("¿Eliminar {name}? Se la saca a los agentes que la usan. No se puede deshacer.", { name }))) return;
    setSaving(true);
    try {
      if (draft!.roles.some(usedAtStart)) await saveTeam(draftToYaml({ ...draft!, roles: withUsers(new Set()) }));
      if (kind === "template") {
        const res = await fetch(`/api/templates?id=${encodeURIComponent(name)}`, { method: "DELETE" });
        if (!res.ok) throw new Error(tr("No se pudo eliminar. Reintentar"));
      } else await deleteLibraryItem(kind, name);
      toast.success(tr("{name} eliminada", { name }));
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex max-h-[92vh] flex-col">
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="flex items-center gap-2 text-[17px] text-ink">
          <Icon size={18} className="text-accent" aria-hidden /> {creating ? meta.fresh() : `${tr("Editar")} ${meta.one()} ·`} {creating ? "" : name}
        </DialogTitle>
        <DialogDescription className="text-ui text-ink-muted">{meta.hint()}</DialogDescription>
      </DialogHeader>
      <div className="grid min-h-0 flex-1 gap-0 overflow-auto md:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)] md:overflow-hidden">
        <section className="flex flex-col gap-4 border-line p-5 md:overflow-auto md:border-r" aria-label={tr("Contenido")}>
          {creating ? (
            <label className="flex flex-col gap-1 text-ui font-medium text-ink">
              {tr("¿Cómo se llama?")}
              <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
              <span className={taken ? "text-meta font-normal text-danger" : "text-meta font-normal text-ink-faint"}>
                {taken ? tr("Ya hay una con ese nombre.") : name ? tr("Se guarda como {name}.", { name }) : tr("Un nombre corto que diga de qué se trata.")}
              </span>
            </label>
          ) : null}
          {kind !== "rule" && !fixed ? (
            <label className="flex flex-col gap-1 text-ui font-medium text-ink">
              {tr("¿Para qué sirve?")}
              <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
              <span className="text-meta font-normal text-ink-faint">{tr("En una línea. El agente la lee para saber cuándo usarla.")}</span>
            </label>
          ) : null}
          {fixed ? (
            <p className="rounded border border-line bg-surface-sunk p-3 text-ui text-ink-muted">{tr("Esta plantilla vino con un equipo importado: acá elegís qué agentes la usan.")}</p>
          ) : (
            <label className="flex shrink-0 flex-col gap-1 text-ui font-medium text-ink">
              {tr("Contenido")}
              <Textarea rows={18} className="min-h-[280px] flex-1 font-mono text-meta" value={text} onChange={(e) => setBody(e.target.value)} />
            </label>
          )}
          {kind === "skill" ? <SkillFiles files={files} onChange={setFiles} /> : null}
        </section>
        <section className="flex flex-col gap-3 p-5 md:overflow-auto" aria-label={tr("Quién la usa")}>
          <div>
            <h3 className="text-ui font-semibold text-ink">{tr("Quién la usa")}</h3>
            <p className="text-meta text-ink-faint">{tr("Marcá los agentes del equipo que trabajan con esto.")}</p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setUsers(new Set(draft.roles.map((r) => r.key)))}>
              {tr("Todos")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setUsers(new Set())}>
              {tr("Ninguno")}
            </Button>
          </div>
          <ul className="flex flex-col gap-1">
            {draft.roles.map((r) => (
              <li key={r.key}>
                <label className="flex cursor-pointer items-start gap-2 rounded border border-transparent px-2 py-1.5 text-ui text-ink hover:border-line hover:bg-surface">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={users.has(r.key)}
                    onChange={(e) => {
                      const next = new Set(users);
                      if (e.target.checked) next.add(r.key);
                      else next.delete(r.key);
                      setUsers(next);
                    }}
                  />
                  <span className="min-w-0">
                    <span className="block font-medium">{r.id}</span>
                    {r.description ? <span className="line-clamp-1 block text-meta text-ink-faint">{r.description}</span> : null}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {!users.size ? <p className="rounded border border-warn bg-warn-tint px-2 py-1.5 text-meta text-warn">{tr("Nadie la usa todavía: marcá al menos un agente para que sirva.")}</p> : null}
        </section>
      </div>
      <DialogFooter className="m-0 flex items-center gap-2 border-t border-line px-5 py-3">
        {!creating && !fixed ? (
          <Button variant="ghost" className="mr-auto text-danger hover:text-danger" onClick={remove} disabled={saving}>
            <Trash2 aria-hidden /> {tr("Eliminar")}
          </Button>
        ) : null}
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {tr("Cancelar")}
        </Button>
        <Button variant="primary" onClick={save} disabled={saving || !ok || (!contentChanged && !usersChanged)}>
          <Save aria-hidden /> {saving ? tr("Guardando…") : tr("Guardar")}
        </Button>
      </DialogFooter>
    </div>
  );
}

const PROBLEM: Record<SkillFileProblem | "repeated", () => string> = {
  empty: () => tr("Ponele un nombre."),
  "skill-md": () => tr("SKILL.md es el contenido de arriba."),
  name: () => tr("Sin espacios ni acentos: letras, números, guiones y puntos."),
  hidden: () => tr("No puede salir de la carpeta de la skill."),
  deep: () => tr("Demasiadas carpetas."),
  type: () => tr("Tiene que ser de texto (.md, .txt, .json, .yaml, .py, .sh…)."),
  big: () => tr("Es demasiado grande."),
  repeated: () => tr("Ya hay otro con ese nombre."),
};

/** Qué tiene mal el archivo `i` de la lista (su nombre, su tamaño, o que se repite), o null. */
function fileProblem(files: SkillFile[], i: number): string | null {
  const rel = cleanRel(files[i].rel);
  const p = skillFileProblem(rel, files[i].content);
  if (p) return PROBLEM[p]();
  return files.some((f, k) => k !== i && cleanRel(f.rel).toLowerCase() === rel.toLowerCase()) ? PROBLEM.repeated() : null;
}

/**
 * **Los archivos de la skill** además de su contenido: las guías que el agente lee cuando el tema toca
 * (`references/`), las plantillas y los datos (`assets/`) y los programas (`scripts/`), como en el estándar de las
 * skills. Se agregan escribiéndolos acá o subiéndolos desde la PC; opensoma los copia con la skill a cada herramienta.
 */
function SkillFiles({ files, onChange }: { files: SkillFile[]; onChange: (files: SkillFile[]) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const { rows, pager } = usePaged(
    files.map((f, i) => ({ f, i })),
    8,
  );
  const full = files.length >= SKILL_FILES_MAX;
  const set = (i: number, patch: Partial<SkillFile>) => onChange(files.map((f, k) => (k === i ? { ...f, ...patch } : f)));
  const free = (wanted: string) => {
    const taken = new Set(files.map((f) => cleanRel(f.rel).toLowerCase()));
    if (!taken.has(wanted.toLowerCase())) return wanted;
    const dot = wanted.lastIndexOf(".");
    for (let n = 2; ; n++) {
      const next = `${wanted.slice(0, dot)}-${n}${wanted.slice(dot)}`;
      if (!taken.has(next.toLowerCase())) return next;
    }
  };
  function add() {
    onChange([...files, { rel: free("references/nuevo.md"), content: "" }]);
    setOpen(files.length);
  }
  async function upload(list: FileList | null) {
    const picked = [...(list ?? [])];
    const next = [...files];
    let skipped = 0;
    for (const file of picked) {
      if (next.length >= SKILL_FILES_MAX || !SKILL_TEXT_FILE.test(file.name) || /^skill\.md$/i.test(file.name)) {
        skipped++;
        continue;
      }
      const content = await file.text();
      const safe = file.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-");
      const taken = new Set(next.map((f) => cleanRel(f.rel).toLowerCase()));
      let rel = `references/${safe}`;
      for (let n = 2; taken.has(rel.toLowerCase()); n++) rel = `references/${safe.replace(/(\.[^.]*)?$/, `-${n}$1`)}`;
      next.push({ rel, content });
    }
    onChange(next);
    if (skipped) toast.warning(tr("{n} archivo(s) no se sumaron: solo van archivos de texto", { n: skipped }));
    if (picker.current) picker.current.value = "";
  }
  const current = open !== null ? files[open] : undefined;
  return (
    <section className="flex shrink-0 flex-col gap-2 rounded border border-line bg-surface p-3" aria-label={tr("Archivos de la skill")}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-ui font-semibold text-ink">
            {tr("Archivos de la skill")} <span className="rounded-full bg-surface-sunk px-1.5 text-[11px] font-normal tabular-nums text-ink-muted">{files.length}</span>
          </h3>
          <p className="text-meta text-ink-faint">{tr("Lo que la skill nombra y el agente abre cuando hace falta: guías en references/, plantillas y datos en assets/, programas en scripts/.")}</p>
        </div>
        <input ref={picker} type="file" multiple className="hidden" onChange={(e) => void upload(e.target.files)} />
        <Button size="sm" variant="secondary" disabled={full} onClick={() => picker.current?.click()}>
          <Upload aria-hidden /> {tr("Subir archivos")}
        </Button>
        <Button size="sm" variant="secondary" disabled={full} onClick={add}>
          <FilePlus2 aria-hidden /> {tr("Agregar archivo")}
        </Button>
      </div>
      {!files.length ? (
        <p className="text-meta text-ink-muted">{tr("Esta skill tiene solo su contenido. Si es larga, pasá el detalle de cada tema a un archivo y nombralo en el contenido.")}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-1">
            {rows.map(({ f, i }) => {
              const problem = fileProblem(files, i);
              return (
                <li key={i} className={`flex items-center gap-2 rounded border px-2 py-1 ${open === i ? "border-accent bg-panel" : "border-line bg-panel"}`}>
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setOpen(open === i ? null : i)}>
                    <FileText size={14} className="shrink-0 text-ink-muted" aria-hidden />
                    <span className="min-w-0 truncate font-mono text-meta text-ink">{cleanRel(f.rel) || tr("(sin nombre)")}</span>
                    {problem ? <span className="shrink-0 text-meta text-danger">{problem}</span> : null}
                  </button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-danger hover:text-danger"
                    aria-label={tr("Quitar {name}", { name: cleanRel(f.rel) })}
                    onClick={() => {
                      onChange(files.filter((_, k) => k !== i));
                      setOpen(null);
                    }}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </li>
              );
            })}
          </ul>
          <Pager {...pager} label={tr("Archivos de la skill")} />
        </>
      )}
      {current && open !== null ? (
        <div className="flex flex-col gap-2 rounded border border-line bg-panel p-3">
          <div className="flex items-end gap-2">
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-meta font-medium text-ink">
              {tr("Nombre del archivo, con su carpeta")}
              <Input className="font-mono text-meta" value={current.rel} onChange={(e) => set(open, { rel: e.target.value })} />
            </label>
            <Button size="sm" variant="ghost" onClick={() => setOpen(null)}>
              <X aria-hidden /> {tr("Cerrar")}
            </Button>
          </div>
          {fileProblem(files, open) ? <p className="text-meta text-danger">{fileProblem(files, open)}</p> : null}
          <Textarea rows={12} className="min-h-[200px] font-mono text-meta" aria-label={tr("Contenido del archivo")} value={current.content} onChange={(e) => set(open, { content: e.target.value })} />
        </div>
      ) : null}
    </section>
  );
}
