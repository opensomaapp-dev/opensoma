"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

type Field = { path: string; label: string; help: string | null; example: string | null; value: string; problem: string | null };
type Requirement = { id: string; pack: string | null; title: string; why: string | null; note: string | null; fields: Field[] };

async function parse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data?.message === "string" ? data.message : tr("Error {status}", { status: res.status }));
  return data as T;
}

const getData = async (team: string | null) =>
  parse<{ requirements: Requirement[] }>(await fetch(`/api/project/data${team ? `?equipo=${encodeURIComponent(team)}` : ""}`));

/**
 * Datos del proyecto que piden los packs del equipo (project.yaml): se completan acá, sin editar el archivo. Cada pack
 * dice qué datos necesita (ej. uno de backend, la identidad de sus paquetes; uno legal, la jurisdicción): el
 * formulario sale de eso, así sirve para cualquier tipo de equipo.
 */
export function ProjectDataDialog({
  open,
  onOpenChange,
  team = null,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Equipo (sus packs deciden qué datos se piden); sin equipo, el por defecto */
  team?: string | null;
  /** Cuando quedó todo completo */
  onSaved?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl border border-line bg-popover shadow-float sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-[15px] font-medium text-ink">{tr("Datos del proyecto")}</DialogTitle>
          <DialogDescription className="text-ui text-ink-muted">
            {tr("Lo que los packs del equipo necesitan saber del proyecto para que los agentes no lo inventen. Se guarda en project.yaml.")}
          </DialogDescription>
        </DialogHeader>
        {open ? <ProjectDataForm team={team} onDone={() => (onSaved?.(), onOpenChange(false))} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function ProjectDataForm({ team, onDone }: { team: string | null; onDone: () => void }) {
  const q = useQuery({ queryKey: ["project-data", team], queryFn: () => getData(team), staleTime: 0, gcTime: 0 });
  if (q.isLoading) {
    return (
      <p className="flex items-center gap-2 px-1 pb-2 text-ui text-ink-muted">
        <Loader2 size={14} className="animate-spin" aria-hidden /> {tr("Cargando…")}
      </p>
    );
  }
  if (q.isError || !q.data) return <p className="px-1 pb-2 text-ui text-danger">{String(q.error ?? tr("No se pudo cargar"))}</p>;
  if (!q.data.requirements.length) return <p className="px-1 pb-2 text-ui text-ink-muted">{tr("Los packs de este equipo no piden datos del proyecto.")}</p>;
  return <Filled key={q.dataUpdatedAt} team={team} initial={q.data.requirements} onDone={onDone} />;
}

function Filled({ team, initial, onDone }: { team: string | null; initial: Requirement[]; onDone: () => void }) {
  const qc = useQueryClient();
  const [reqs, setReqs] = useState(initial);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(initial.flatMap((r) => r.fields.map((f) => [f.path, f.value]))));
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      const r = await parse<{ ok: boolean; requirements: Requirement[] }>(
        await fetch("/api/project/data", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ team, values }) }),
      );
      setReqs(r.requirements);
      qc.invalidateQueries({ queryKey: ["doctor"] });
      if (r.ok) {
        toast.success(tr("Datos del proyecto guardados"));
        onDone();
      } else toast.warning(tr("Guardado, pero todavía falta algún dato o tiene otro formato"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto px-1 pb-1"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {reqs.map((r) => {
        const done = r.fields.every((f) => !f.problem);
        return (
          <section key={`${r.pack ?? ""}:${r.id}`} className="flex flex-col gap-3 rounded border border-line p-3">
            <div>
              <h3 className="flex items-center gap-2 text-ui font-semibold text-ink">
                {done ? <CheckCircle2 size={14} className="text-ok" aria-label={tr("completo")} /> : null}
                {r.title}
                {r.pack ? <span className="rounded-full border border-line px-2 text-[11px] font-normal text-ink-muted">{tr("pack")} {r.pack}</span> : null}
              </h3>
              {r.why ? <p className="text-meta text-ink-muted">{tr("Para qué:")} {r.why}.</p> : null}
            </div>
            {r.fields.map((f) => {
              const id = `pd-${r.id}-${f.path}`;
              const shown = f.problem && f.problem !== "falta" ? f.problem : null;
              return (
                <div key={f.path} className="flex flex-col gap-1">
                  <label htmlFor={id} className="text-ui text-ink">
                    {f.label}
                    {f.label !== f.path ? <span className="ml-2 font-mono text-[11px] text-ink-faint">{f.path}</span> : null}
                  </label>
                  <Input
                    id={id}
                    value={values[f.path] ?? ""}
                    placeholder={f.example ? `ej. ${f.example}` : undefined}
                    onChange={(e) => setValues((v) => ({ ...v, [f.path]: e.target.value }))}
                    aria-invalid={Boolean(f.problem)}
                    className={cn("font-mono", f.problem && "border-warn")}
                  />
                  {f.help ? <p className="text-meta text-ink-faint">{f.help}</p> : null}
                  {shown ? <p className="text-meta text-warn">{shown}</p> : null}
                </div>
              );
            })}
            {r.note ? <p className="text-meta text-ink-muted">{r.note}</p> : null}
          </section>
        );
      })}
      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          <Save aria-hidden /> {saving ? tr("Guardando…") : tr("Guardar")}
        </Button>
      </div>
    </form>
  );
}
