"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { parse as parseYaml, stringify as toYaml } from "yaml";
import { Bot, Save, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { ChipMultiSelect } from "@/components/packs/ChipMultiSelect";
import { slug } from "@/components/packs/NewPackDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { type Pack, updatePack } from "@/lib/api";
import { createPackAgent, deletePackAgent, getPackAgent, savePackAgent } from "@/lib/api/pack-files";
import { tr } from "@/i18n/text";

/** Un agente nuevo del pack (no puede ser el nombre de uno: llevan solo minúsculas, números y guiones). */
export const NEW_PACK_AGENT = ":nuevo";

/** El archivo de un agente: su encabezado (`---`, lo que no son instrucciones) y sus instrucciones. */
export function splitDoc(content: string): { head: string; body: string } {
  const m = content.replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---\n?/);
  return m ? { head: m[1], body: content.replace(/\r\n/g, "\n").slice(m[0].length).replace(/^\n+/, "") } : { head: "", body: content };
}

/** La descripción del encabezado (una línea: qué hace). */
function headDescription(head: string): string {
  try {
    const d = (parseYaml(head) as { description?: unknown } | null)?.description;
    return typeof d === "string" ? d.replace(/\s+/g, " ").trim() : "";
  } catch {
    return "";
  }
}

/** El archivo con la descripción y las instrucciones nuevas (el resto del encabezado queda igual). */
function joinDoc(head: string, description: string, body: string): string {
  let next = head;
  if (description !== headDescription(head)) {
    try {
      const doc = (parseYaml(head) as Record<string, unknown> | null) ?? {};
      next = toYaml({ ...doc, description }, { lineWidth: 110 }).trimEnd();
    } catch {
      next = head;
    }
  }
  return `${next ? `---\n${next}\n---\n\n` : ""}${body.trim()}\n`;
}

const starter = (title: string, description: string) =>
  `# ${title}\n\n## Tu rol\n\n${description || "…"}\n\n## Cómo trabajás\n\n1. Leé la tarea y el contexto antes de empezar.\n2. Usá tus skills y respetá tus reglas.\n3. Si algo no está claro, preguntá antes de suponer.\n\n## Qué entregás\n\n- …\n`;

/**
 * **Un agente del pack**, en una ventana: qué hace, sus instrucciones y, a la derecha, lo que usa —sus skills, reglas y
 * plantillas, elegidas entre las del pack—. Con `agentId` = `NEW_PACK_AGENT` crea uno. Todo se guarda con «Guardar»:
 * el archivo del agente y lo que el pack le asigna.
 */
export function PackAgentDialog({ pack, agentId, onClose }: { pack: Pack; agentId: string | null; onClose: () => void }) {
  return (
    <Dialog open={Boolean(agentId)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] w-[min(1080px,calc(100vw-2rem))] max-w-none gap-0 overflow-hidden p-0 sm:max-w-none">
        {agentId ? <Loader key={agentId} pack={pack} agentId={agentId} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Loader({ pack, agentId, onClose }: { pack: Pack; agentId: string; onClose: () => void }) {
  const creating = agentId === NEW_PACK_AGENT;
  const doc = useQuery({ queryKey: ["pack-agent", pack.name, agentId], queryFn: () => getPackAgent(pack.name, agentId), enabled: !creating, staleTime: 0 });
  if (!creating && doc.isLoading) {
    return (
      <div className="flex flex-col gap-3 p-6">
        <DialogTitle className="sr-only">{agentId}</DialogTitle>
        <Skeleton className="h-8 w-1/2 bg-surface-sunk" />
        <Skeleton className="h-64 bg-surface-sunk" />
      </div>
    );
  }
  if (!creating && (doc.isError || !doc.data)) {
    return (
      <div className="p-6">
        <DialogTitle className="text-[17px] text-ink">{agentId}</DialogTitle>
        <p className="mt-2 text-ui text-danger">{tr("No se pudo abrir el agente. Reintentar")}</p>
      </div>
    );
  }
  return <Form pack={pack} agentId={agentId} content={doc.data?.content ?? ""} onClose={onClose} />;
}

function Form({ pack, agentId, content, onClose }: { pack: Pack; agentId: string; content: string; onClose: () => void }) {
  const qc = useQueryClient();
  const creating = agentId === NEW_PACK_AGENT;
  const [start] = useState(() => splitDoc(content));
  const mine = pack.bindings[agentId];
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState(() => headDescription(start.head));
  // Agente nuevo: las instrucciones arrancan con un esqueleto hasta que se las escribe (null = todavía el esqueleto)
  const [body, setBody] = useState<string | null>(creating ? null : start.body);
  const [skills, setSkills] = useState<string[]>(mine?.skills ?? []);
  const [rules, setRules] = useState<string[]>(mine?.rules ?? []);
  const [templates, setTemplates] = useState<string[]>(mine?.templates ?? []);
  const [saving, setSaving] = useState(false);
  const id = creating ? slug(title) : agentId;
  const taken = creating && pack.agents.includes(id);
  const reserved = creating && id.startsWith("team-");
  const text = body ?? starter(title.trim() || tr("Nuevo agente"), description.trim());
  const same = (a: string[], b: string[] = []) => a.length === b.length && a.every((x) => b.includes(x));
  const docChanged = creating || description !== headDescription(start.head) || text.trim() !== start.body.trim();
  const linksChanged = !same(skills, mine?.skills) || !same(rules, mine?.rules) || !same(templates, mine?.templates ?? []);
  const ok = Boolean(id) && !taken && !reserved && Boolean(text.trim());

  async function save() {
    setSaving(true);
    try {
      if (creating) {
        await createPackAgent(pack.name, { id, description: description.trim(), label: title.trim() });
        // (el encabezado lo arma opensoma: se conserva y se le ponen las instrucciones escritas acá)
        const head = splitDoc((await getPackAgent(pack.name, id)).content).head;
        await savePackAgent(pack.name, id, joinDoc(head, description.trim(), text));
      } else if (docChanged) {
        await savePackAgent(pack.name, id, joinDoc(start.head, description.trim(), text));
      }
      if (linksChanged || creating) {
        const bindings = { ...pack.bindings };
        if (skills.length || rules.length || templates.length) bindings[id] = { skills, rules, ...(templates.length ? { templates } : {}) };
        else delete bindings[id];
        await updatePack(pack.id, { bindings });
      }
      qc.invalidateQueries({ queryKey: ["pack", pack.id] });
      qc.invalidateQueries({ queryKey: ["pack-agents", pack.name] });
      qc.invalidateQueries({ queryKey: ["packs"] });
      // (el equipo ofrece los agentes de los packs al sumar uno)
      qc.invalidateQueries({ queryKey: ["team"] });
      toast.success(creating ? tr("{id} se sumó al pack", { id }) : tr("{id} guardado", { id }));
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr("No se pudo guardar. Reintentar"));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm(tr("¿Eliminar a {id} del pack? Se borran sus instrucciones. No se puede deshacer.", { id }))) return;
    setSaving(true);
    try {
      await deletePackAgent(pack.name, id);
      if (pack.bindings[id]) {
        const bindings = { ...pack.bindings };
        delete bindings[id];
        await updatePack(pack.id, { bindings });
      }
      qc.invalidateQueries({ queryKey: ["pack", pack.id] });
      qc.invalidateQueries({ queryKey: ["pack-agents", pack.name] });
      qc.invalidateQueries({ queryKey: ["packs"] });
      toast.success(tr("{id} eliminado", { id }));
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr("No se pudo eliminar. Reintentar"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex max-h-[92vh] flex-col">
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="flex items-center gap-2 text-[17px] text-ink">
          {creating ? <UserPlus size={18} className="text-accent" aria-hidden /> : <Bot size={18} className="text-accent" aria-hidden />}
          {creating ? tr("Nuevo agente ·") : tr("Editar agente ·")} {creating ? pack.name : agentId}
        </DialogTitle>
        <DialogDescription className="text-ui text-ink-muted">{tr("Qué hace, cómo trabaja y qué usa del pack. Se guarda al tocar Guardar.")}</DialogDescription>
      </DialogHeader>
      <div className="grid min-h-0 flex-1 gap-0 overflow-auto md:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)] md:overflow-hidden">
        <section className="flex flex-col gap-4 border-line p-5 md:overflow-auto md:border-r" aria-label={tr("El agente")}>
          {creating ? (
            <label className="flex flex-col gap-1 text-ui font-medium text-ink">
              {tr("¿Cómo se llama?")}
              <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr("Ej.: Revisor de contratos")} />
              <span className={taken || reserved ? "text-meta font-normal text-danger" : "text-meta font-normal text-ink-faint"}>
                {taken ? tr("Ya hay un agente con ese nombre en el pack.") : reserved ? tr("El nombre no puede empezar con «team-».") : id ? tr("Se guarda como {name}.", { name: id }) : tr("El rol que cumple, en pocas palabras.")}
              </span>
            </label>
          ) : null}
          <label className="flex flex-col gap-1 text-ui font-medium text-ink">
            {tr("¿Qué hace?")}
            <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={tr("En una línea: lo que resuelve este agente.")} />
            <span className="text-meta font-normal text-ink-faint">{tr("Se ve en su tarjeta, y quien reparte el trabajo lo usa para saber qué darle.")}</span>
          </label>
          <label className="flex min-h-0 flex-1 flex-col gap-1 text-ui font-medium text-ink">
            {tr("Instrucciones")}
            <Textarea rows={18} className="min-h-[260px] flex-1 font-mono text-meta" value={text} onChange={(e) => setBody(e.target.value)} />
            <span className="text-meta font-normal text-ink-faint">{tr("Qué hace este agente y cómo trabaja: sus pasos, lo que entrega y lo que no hace.")}</span>
          </label>
        </section>
        <section className="flex flex-col gap-5 p-5 md:overflow-auto" aria-label={tr("Lo que usa del pack")}>
          <div>
            <h3 className="text-ui font-semibold text-ink">{tr("Lo que usa del pack")}</h3>
            <p className="text-meta text-ink-faint">{tr("Elegí entre lo que trae el pack. Un equipo que sume a este agente lo recibe así.")}</p>
          </div>
          <ChipMultiSelect id="agent-skills" label={tr("Skills")} options={pack.skills} value={skills} onChange={setSkills} emptyHint={pack.skills.length ? tr("Ninguna") : tr("El pack todavía no tiene skills.")} />
          <ChipMultiSelect id="agent-rules" label={tr("Reglas")} options={pack.rules} value={rules} onChange={setRules} emptyHint={pack.rules.length ? tr("Ninguna") : tr("El pack todavía no tiene reglas.")} />
          <ChipMultiSelect
            id="agent-templates"
            label={tr("Plantillas")}
            options={pack.templates}
            value={templates}
            onChange={setTemplates}
            emptyHint={pack.templates.length ? tr("Ninguna") : tr("El pack todavía no tiene plantillas.")}
          />
        </section>
      </div>
      <DialogFooter className="m-0 flex items-center gap-2 border-t border-line px-5 py-3">
        {!creating ? (
          <Button variant="ghost" className="mr-auto text-danger hover:text-danger" onClick={remove} disabled={saving}>
            <Trash2 aria-hidden /> {tr("Eliminar")}
          </Button>
        ) : null}
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {tr("Cancelar")}
        </Button>
        <Button variant="primary" onClick={save} disabled={saving || !ok || (!docChanged && !linksChanged)}>
          <Save aria-hidden /> {saving ? tr("Guardando…") : tr("Guardar")}
        </Button>
      </DialogFooter>
    </div>
  );
}
