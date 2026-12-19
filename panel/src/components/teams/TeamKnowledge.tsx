"use client";

import { type ReactNode, useRef, useState } from "react";
import { Bot, FileCode2, FileText, FolderInput, Plus, Puzzle } from "lucide-react";
import { toast } from "sonner";
import { importSkills } from "@/lib/api/team";
import { SKILL_FILE_MAX, SKILL_TEXT_FILE } from "@/lib/skill-files";
import { Button } from "@/components/ui/button";
import { Pager, usePaged } from "@/components/ui/pager";
import { type ItemKind, type ItemRef, TeamItemDialog } from "@/components/teams/TeamItemDialog";
import type { TeamEditorData } from "@/types/team";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

const bare = (id: string) => id.replace(/\.md$/i, "");

/**
 * **Lo que sabe el equipo**: sus skills, reglas y plantillas, en tres bloques de tarjetas debajo de los agentes. Cada
 * tarjeta dice para qué sirve y qué agentes la usan (o «sin usar»); se abre en una ventana para cambiarla y marcar
 * quién la usa, y cada bloque tiene su botón para crear una nueva.
 */
export function TeamKnowledge({ data, working, onChange }: { data: TeamEditorData; working: boolean; onChange: () => void }) {
  const [item, setItem] = useState<ItemRef | null>(null);
  const roles = Object.entries(data.team?.roles ?? {});
  // Quién usa cada cosa: lo que tiene cada agente (y lo que le suma su pack, si todavía no se lo abrió)
  const users = (kind: ItemKind, id: string) =>
    roles
      .filter(([rid, r]) => {
        const own = kind === "skill" ? (r.skills ?? []) : kind === "rule" ? (r.rules ?? []).map(bare) : (r.templates ?? []);
        const eff = data.effective[rid];
        const fromPack = kind === "skill" ? (eff?.skills ?? []) : kind === "rule" ? (eff?.rules ?? []).map(bare) : (eff?.templates ?? []);
        return own.includes(bare(id)) || fromPack.includes(bare(id));
      })
      .map(([rid]) => rid);
  const add = (kind: ItemKind, label: string) => (
    <Button size="sm" variant="secondary" disabled={working} title={working ? tr("Hay sesiones trabajando: esperá a que terminen") : undefined} onClick={() => setItem({ kind, id: null })}>
      <Plus aria-hidden /> {label}
    </Button>
  );
  // Importar skills: la persona elige una carpeta (una skill, o una con varias adentro) y entran con todos sus archivos
  const folder = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  async function importFolder(list: FileList | null) {
    const picked = [...(list ?? [])];
    if (folder.current) folder.current.value = "";
    if (!picked.length) return;
    setImporting(true);
    try {
      const files: { path: string; content: string }[] = [];
      for (const f of picked) {
        const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
        // Las copias que dejan las herramientas (.claude/, .cursor/…) y lo que no es texto no se leen
        if (rel.split("/").some((s) => s.startsWith(".") || s === "node_modules")) continue;
        if (!SKILL_TEXT_FILE.test(f.name) || f.size > SKILL_FILE_MAX || files.length >= 2000) continue;
        files.push({ path: rel, content: await f.text() });
      }
      if (!files.some((f) => /(^|\/)SKILL\.md$/i.test(f.path))) throw new Error(tr("En esa carpeta no hay ninguna skill: una skill es una carpeta con un archivo SKILL.md"));
      let out = await importSkills(files);
      if (out.existing.length) {
        if (!window.confirm(tr("Ya tenés {names}. ¿Reemplazarlas por las de la carpeta?", { names: out.existing.join(", ") }))) return;
        out = await importSkills(files, true);
      }
      toast.success(tr("Se importó: {names}", { names: out.imported.join(", ") }));
      if (out.skipped.length) toast.warning(tr("{n} archivo(s) no se trajeron: solo van archivos de texto", { n: out.skipped.length }));
      onChange();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
    }
  }
  const skillActions = (
    <div className="flex flex-wrap gap-2">
      <input ref={folder} type="file" multiple className="hidden" {...({ webkitdirectory: "" } as object)} onChange={(e) => void importFolder(e.target.files)} />
      <Button
        size="sm"
        variant="secondary"
        disabled={working || importing}
        title={working ? tr("Hay sesiones trabajando: esperá a que terminen") : tr("Elegí la carpeta de una skill (la que tiene el SKILL.md) o una carpeta con varias")}
        onClick={() => folder.current?.click()}
      >
        <FolderInput aria-hidden /> {importing ? tr("Importando…") : tr("Importar skill")}
      </Button>
      {add("skill", tr("Nueva skill"))}
    </div>
  );
  return (
    <>
      <Block
        icon={Puzzle}
        title={tr("Skills")}
        hint={tr("Cómo se hace cada cosa. Un agente trabaja con las skills que tiene marcadas.")}
        action={skillActions}
        empty={tr("Todavía no hay skills. Una skill explica paso a paso cómo hacer un tipo de trabajo.")}
        items={data.available.skills}
        render={(id) => <Card key={id} icon={Puzzle} title={id} text={data.available.descriptions?.skills[id] ?? ""} users={users("skill", id)} onClick={() => setItem({ kind: "skill", id })} />}
      />
      <Block
        icon={FileText}
        title={tr("Reglas")}
        hint={tr("Lo que siempre se respeta: límites, formatos, lo que no se hace.")}
        action={add("rule", tr("Nueva regla"))}
        empty={tr("Todavía no hay reglas. Una regla dice algo que los agentes tienen que cumplir siempre.")}
        items={data.available.rules}
        render={(id) => <Card key={id} icon={FileText} title={bare(id)} text={data.available.descriptions?.rules[id] ?? ""} users={users("rule", id)} onClick={() => setItem({ kind: "rule", id: bare(id) })} />}
      />
      <Block
        icon={FileCode2}
        title={tr("Plantillas")}
        hint={tr("Los documentos modelo que los agentes completan (un informe, una especificación, un acta).")}
        action={add("template", tr("Nueva plantilla"))}
        empty={tr("Todavía no hay plantillas. Una plantilla le da al agente el formato de lo que tiene que entregar.")}
        items={data.available.templates}
        render={(t) => <Card key={t.id} icon={FileCode2} title={t.name || t.id} text={t.description} users={users("template", t.id)} onClick={() => setItem({ kind: "template", id: t.id })} />}
      />
      <TeamItemDialog data={data} item={item} onClose={() => setItem(null)} onSaved={onChange} />
    </>
  );
}

/** Un bloque: su título, cuántas hay, su botón y las tarjetas (con paginador si son muchas). */
function Block<T>({ icon: Icon, title, hint, action, empty, items, render }: { icon: typeof Bot; title: string; hint: string; action: ReactNode; empty: string; items: T[]; render: (item: T) => ReactNode }) {
  const { rows, pager } = usePaged(items, 12);
  return (
    <section className="overflow-hidden rounded-container border border-line bg-panel">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <Icon size={17} className="shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            {title} <span className="rounded-full bg-surface-sunk px-1.5 text-[11px] font-normal tabular-nums text-ink-muted">{items.length}</span>
          </h2>
          <p className="text-meta text-ink-faint">{hint}</p>
        </div>
        {action}
      </div>
      {!items.length ? (
        <p className="px-4 py-6 text-ui text-ink-muted">{empty}</p>
      ) : (
        <>
          <ul className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">{rows.map(render)}</ul>
          <Pager {...pager} label={title} className="border-t border-line px-4 py-2" />
        </>
      )}
    </section>
  );
}

function Card({ icon: Icon, title, text, users, onClick }: { icon: typeof Bot; title: string; text: string; users: string[]; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className="flex h-full w-full flex-col gap-1.5 rounded border border-line bg-surface p-3 text-left transition-colors hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span className="flex items-center gap-2">
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-surface-sunk text-ink-muted">
            <Icon size={14} aria-hidden />
          </span>
          <span className="min-w-0 truncate text-ui font-medium text-ink">{title}</span>
        </span>
        {text ? <span className="line-clamp-2 text-meta text-ink-muted">{text}</span> : null}
        <span className="mt-auto pt-1">
          {users.length ? (
            <span className={cn("inline-flex flex-wrap items-center gap-1 text-[11px] text-ink-muted")} title={users.join(", ")}>
              <Bot size={11} aria-hidden />
              {users.slice(0, 3).join(", ")}
              {users.length > 3 ? ` +${users.length - 3}` : ""}
            </span>
          ) : (
            <span className="rounded border border-warn bg-warn-tint px-1.5 py-0.5 text-[11px] text-warn">{tr("sin usar")}</span>
          )}
        </span>
      </button>
    </li>
  );
}
