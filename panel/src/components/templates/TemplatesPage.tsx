"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileCode2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ChipMultiSelect } from "@/components/packs/ChipMultiSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { Loading } from "@/components/feedback/Loading";
import { tr } from "@/i18n/text";

type Template = {
  id: string;
  name: string;
  type: string;
  step: string;
  description: string;
  placeholders: string[];
  skills: string[];
  agents: string[];
  content: string;
};
type Data = { templates: Template[]; skills: string[]; agents: string[] };

const EMPTY: Template = { id: "", name: "", type: "", step: "", description: "", placeholders: [], skills: [], agents: [], content: "" };
const placeholdersIn = (content: string) => [...new Set([...content.matchAll(/\{\{\s*([A-Z][A-Z0-9_]*)\s*\}\}/g)].map((m) => m[1]))];

async function fetchTemplates(): Promise<Data> {
  const res = await fetch("/api/templates");
  const data = await res.json();
  if (!res.ok) throw new Error(data.message ?? tr("No se pudieron leer las plantillas"));
  return data;
}

/** Plantillas de la biblioteca: archivos base con placeholders que usan las skills y los agentes del equipo. */
export function TemplatesPage() {
  const q = useQuery({ queryKey: ["templates"], queryFn: fetchTemplates });
  const [editing, setEditing] = useState<{ template: Template; isNew: boolean } | null>(null);

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 p-4 sm:p-6">
        <section className="flex flex-wrap items-start gap-3 rounded-container border border-line bg-panel p-4">
          <FileCode2 size={20} className="mt-0.5 text-ink-muted" aria-hidden />
          <div className="min-w-0 flex-1">
            <h2 className="text-[15px] font-semibold text-ink">{tr("Plantillas")}</h2>
            <p className="mt-1 text-ui text-ink-muted">
              {tr("Archivos base con placeholders")} <code className="font-mono">{"{{NOMBRE}}"}</code> {tr("(un pom.xml, un Dockerfile, una clase…). Asignalas a")} <strong>{tr("skills")}</strong> {tr("(todo rol con esa skill la recibe) o a")} <strong>{tr("agentes base")}</strong> {tr("(ej. todos los DevOps). También se suman a un rol puntual desde Equipo → Armar equipo. Los agentes reciben la lista con la ruta de cada una y reemplazan los placeholders con los datos del proyecto.")}
            </p>
          </div>
          <Button onClick={() => setEditing({ template: { ...EMPTY }, isNew: true })}>
            <Plus aria-hidden /> {tr("Nueva plantilla")}
          </Button>
        </section>

        {q.isLoading ? <Loading className="" label={tr("Cargando plantillas…")} /> : null}
        {q.isError ? <p className="text-ui text-danger">{String(q.error)}</p> : null}
        {q.data && !q.data.templates.length ? (
          <p className="rounded-container border border-dashed border-line p-6 text-center text-ui text-ink-muted">
            {tr("Todavía no hay plantillas. Las traen los packs (ej. java-v7) o las creás con “Nueva plantilla”.")}
          </p>
        ) : null}

        <ul className="grid gap-3 md:grid-cols-2">
          {q.data?.templates.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => setEditing({ template: t, isNew: false })}
                className="flex h-full w-full flex-col gap-1.5 rounded-container border border-line bg-panel p-4 text-left hover:border-line-strong hover:bg-surface-hover"
              >
                <div className="flex items-center gap-2">
                  <span className="truncate font-mono text-ui font-semibold text-ink">{t.id}</span>
                  {t.type ? <span className="rounded bg-neutral-tint px-1.5 py-0.5 text-[11px] text-ink-muted">{t.type}</span> : null}
                </div>
                {t.description ? <p className="text-meta text-ink-muted">{t.description}</p> : null}
                <p className="text-[11px] text-ink-faint">
                  {t.placeholders.length ? `Placeholders: ${t.placeholders.join(", ")}` : tr("Sin placeholders")}
                </p>
                <p className="text-[11px] text-ink-faint">
                  {[t.skills.length ? `skills: ${t.skills.join(", ")}` : "", t.agents.length ? `agentes: ${t.agents.join(", ")}` : ""].filter(Boolean).join(" · ") ||
                    tr("Sin asignar (se suma a un rol desde Armar equipo)")}
                </p>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {editing && q.data ? (
        <TemplateEditor
          key={editing.template.id || "nueva"}
          initial={editing.template}
          isNew={editing.isNew}
          skills={q.data.skills}
          agents={q.data.agents}
          taken={q.data.templates.map((t) => t.id)}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

function TemplateEditor({
  initial,
  isNew,
  skills,
  agents,
  taken,
  onClose,
}: {
  initial: Template;
  isNew: boolean;
  skills: string[];
  agents: string[];
  taken: string[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [t, setT] = useState<Template>(initial);
  const [busy, setBusy] = useState(false);
  const detected = useMemo(() => placeholdersIn(t.content), [t.content]);
  const missingDecl = detected.filter((p) => !t.placeholders.includes(p));
  const idTaken = isNew && taken.includes(t.id.trim());
  const set = (patch: Partial<Template>) => setT((prev) => ({ ...prev, ...patch }));

  async function save() {
    setBusy(true);
    try {
      const res = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...t, placeholders: [...new Set([...t.placeholders, ...detected])] }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? tr("No se pudo guardar"));
      toast.success(tr("Plantilla {id} guardada", { id: t.id }), {
        description: data.rebuild ? tr("Agentes actualizados ({written} archivo(s))", { written: data.rebuild.written }) : tr("Todavía no hay equipo: se usa cuando lo armes"),
      });
      await qc.invalidateQueries({ queryKey: ["templates"] });
      await qc.invalidateQueries({ queryKey: ["team"] });
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(tr("¿Borrar la plantilla {id}? Los agentes dejan de recibirla.", { id: t.id }))) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/templates?id=${encodeURIComponent(t.id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json()).message ?? tr("No se pudo borrar"));
      toast.success(tr("Plantilla {id} borrada", { id: t.id }));
      await qc.invalidateQueries({ queryKey: ["templates"] });
      await qc.invalidateQueries({ queryKey: ["team"] });
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{isNew ? tr("Nueva plantilla") : t.id}</SheetTitle>
          <SheetDescription>
            {tr("Escribí el archivo con placeholders")} <code className="font-mono">{"{{NOMBRE}}"}</code> {tr("donde van los datos del proyecto.")}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-6">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tpl-id">{tr("Id")}</Label>
              <Input id="tpl-id" value={t.id} disabled={!isNew} onChange={(e) => set({ id: e.target.value })} placeholder="Dockerfile.native" className="font-mono" />
              {idTaken ? <span className="text-[11px] text-danger">{tr("Ya existe una plantilla con ese id")}</span> : null}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tpl-name">{tr("Nombre")}</Label>
              <Input id="tpl-name" value={t.name} onChange={(e) => set({ name: e.target.value })} placeholder={tr("Dockerfile Native")} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tpl-type">{tr("Tipo")}</Label>
              <Input id="tpl-type" value={t.type} onChange={(e) => set({ type: e.target.value })} placeholder={tr("docker, maven, java, yaml…")} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tpl-step">{tr("Paso")}</Label>
              <Input id="tpl-step" value={t.step} onChange={(e) => set({ step: e.target.value })} placeholder={tr("scaffold, build, deploy…")} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tpl-desc">{tr("Para qué sirve")}</Label>
            <Input id="tpl-desc" value={t.description} onChange={(e) => set({ description: e.target.value })} placeholder={tr("Lo que ve el agente en su lista")} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tpl-content">{tr("Contenido")}</Label>
            <Textarea
              id="tpl-content"
              value={t.content}
              onChange={(e) => set({ content: e.target.value })}
              rows={16}
              spellCheck={false}
              className="font-mono text-meta"
              placeholder={"```dockerfile\nFROM eclipse-temurin:{{JAVA_VERSION}}-jre\n```"}
            />
            <span className="text-[11px] text-ink-faint">
              {detected.length ? tr("Placeholders en el contenido: {v1}", { v1: detected.join(", ") }) : tr("Sin placeholders todavía")}
              {missingDecl.length ? " " + tr("· se agregan solos al guardar") : ""}
            </span>
          </div>
          <ChipMultiSelect
            id="tpl-skills"
            label={tr("La usan estas skills (todo rol con la skill la recibe)")}
            options={skills}
            value={t.skills}
            onChange={(v) => set({ skills: v })}
            emptyHint={tr("Ninguna")}
          />
          <ChipMultiSelect
            id="tpl-agents"
            label={tr("La reciben estos agentes base")}
            options={agents}
            value={t.agents}
            onChange={(v) => set({ agents: v })}
            emptyHint={tr("Ninguno (o sumala a un rol desde Armar equipo)")}
          />
          <div className="flex flex-wrap gap-2">
            <Button onClick={save} disabled={busy || !t.id.trim() || !t.content.trim() || idTaken}>
              <Save aria-hidden /> {tr("Guardar")}
            </Button>
            {!isNew ? (
              <Button variant="danger" onClick={remove} disabled={busy}>
                <Trash2 aria-hidden /> {tr("Borrar")}
              </Button>
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
