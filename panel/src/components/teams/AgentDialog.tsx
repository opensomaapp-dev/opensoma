"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpen, Save, Shirt, UserCog, UserPlus } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RoleFields } from "@/components/team/TeamEditor";
import { LookButtons, LookFields, Preview, randomLook } from "@/components/office/LookEditor";
import { TeamSaveError, getBaseAgent, saveBaseAgent, saveTeam } from "@/lib/api/team";
import { Textarea } from "@/components/ui/textarea";
import { useOfficeLooks } from "@/lib/hooks/office-style";
import { loadLightPack, resolveLook, type LightArt, type Look } from "@/lib/office/people";
import { STAGE_LABEL, type RoleDraft, type TeamDraft, customPreset, draftFromEditor, draftToYaml, packAssigned, roleFromPreset } from "@/lib/team-draft";
import type { RolePreset, Stage, TeamEditorData } from "@/types/team";
import { tr } from "@/i18n/text";

/**
 * **Editar un agente** desde Equipos, en una ventana: a la izquierda cómo se ve en la oficina (la misma persona del
 * juego, con todo para vestirla) y a la derecha todo lo del agente (lo mismo que su ficha en Armar equipo). Nada se
 * guarda hasta «Guardar»: el agente con el resto del equipo (`saveTeam`) y su aspecto en el proyecto (`/api/office/looks`).
 * Con `roleId` = `NEW_AGENT` (no puede ser el nombre de un rol: llevan solo minúsculas, números y guiones) es **Nuevo agente**: arriba se elige en qué etapa trabaja y de qué agente parte (los que
 * traen los packs, o uno en blanco), y se suma al equipo al guardar.
 */
export const NEW_AGENT = ":nuevo";

export function AgentDialog({ data, roleId, onClose, onSaved }: { data: TeamEditorData; roleId: string | null; onClose: () => void; onSaved: () => void }) {
  return (
    <Dialog open={Boolean(roleId)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] w-[min(1180px,calc(100vw-2rem))] max-w-none gap-0 overflow-hidden p-0 sm:max-w-none">
        {/* (una ventana nueva por agente: arranca de lo guardado) */}
        {roleId ? <AgentForm key={roleId} data={data} roleId={roleId} onClose={onClose} onSaved={onSaved} /> : null}
      </DialogContent>
    </Dialog>
  );
}

/** Los agentes de los que se puede partir (los que declaran los packs), con su clave. */
const presetKey = (p: RolePreset) => `${p.base}#${p.id}`;

/** Un agente nuevo armado a partir de otro (o en blanco), con un nombre que no esté usado. */
function newRole(data: TeamEditorData, draft: TeamDraft, stage: Stage, preset: string, key: string): RoleDraft {
  const p = data.available.bases.flatMap((b) => b.presets ?? []).find((x) => presetKey(x) === preset) ?? customPreset(stage);
  const others = draft.roles.filter((r) => r.key !== key);
  const role = roleFromPreset({ ...p, stage }, data.available.tools, others.map((r) => r.id), draft.mcp.map((m) => m.name).filter(Boolean), packAssigned(data, p.base, p.area ?? ""));
  return { ...role, key };
}

function AgentForm({ data, roleId, onClose, onSaved }: { data: TeamEditorData; roleId: string; onClose: () => void; onSaved: () => void }) {
  const creating = roleId === NEW_AGENT;
  const [draft, setDraft] = useState<TeamDraft | null>(() => {
    const d = draftFromEditor(data, data.projectName);
    if (!d || !creating) return d;
    // El nuevo arranca en blanco, en la etapa de las tareas; se suma al final del equipo
    return { ...d, roles: [...d.roles, newRole(data, d, "task", "", "nuevo-agente")] };
  });
  const start = useMemo(() => draft?.roles.find((r) => (creating ? r.key === "nuevo-agente" : r.id === roleId)) ?? null, [draft, roleId, creating]);
  // (la clave del rol no cambia aunque se le cambie el nombre)
  const [key] = useState(() => start?.key ?? null);
  const [original] = useState(() => (creating ? "" : JSON.stringify(start)));
  // Nuevo agente: de cuál parte
  const [preset, setPreset] = useState("");
  const role = draft?.roles.find((r) => r.key === key) ?? null;
  const { looks, save: saveLook } = useOfficeLooks();
  const [pack, setPack] = useState<LightArt | null>(null);
  // El aspecto que se va eligiendo: undefined = no se tocó; null = volver al que le toca
  const [look, setLook] = useState<Partial<Look> | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  // Las instrucciones del agente base: lo que hace de verdad (vienen de su pack); lo editado, por agente base
  const qc = useQueryClient();
  const baseId = role?.base ?? "";
  const baseDoc = useQuery({ queryKey: ["base-agent", baseId], queryFn: () => getBaseAgent(baseId), enabled: !!baseId, staleTime: 30_000 });
  const [baseEdit, setBaseEdit] = useState<{ base: string; text: string } | null>(null);
  useEffect(() => {
    let alive = true;
    void loadLightPack().then((p) => alive && setPack(p));
    return () => {
      alive = false;
    };
  }, []);
  if (!draft || !role) return <p className="p-6 text-ui text-danger">{tr("No se encontró ese agente en el equipo")}</p>;

  const atlas = pack?.atlas.personas ?? null;
  // El aspecto por defecto sale del orden del rol en el equipo, como en la oficina (el nuevo va al final)
  const index = creating ? data.order.length : Math.max(0, data.order.indexOf(roleId));
  const lookId = creating ? role.id : roleId;
  const shown: Look = resolveLook(look === undefined ? looks[lookId] : look, lookId, index, atlas);
  const change = (patch: Partial<Look>) => setLook({ ...shown, ...patch });
  const patchRole = (patch: Partial<RoleDraft>) => setDraft((d) => (d ? { ...d, roles: d.roles.map((r) => (r.key === key ? { ...r, ...patch } : r)) } : d));
  const idTaken = draft.roles.some((r) => r.key !== key && r.id === role.id);
  const roleChanged = JSON.stringify(role) !== original;
  const renamed = !creating && role.id !== roleId;
  const presets = data.available.bases.flatMap((b) => b.presets ?? []).filter((p) => p.stage === role.stage);
  // Cambiar la etapa o el agente de partida rearma el nuevo (lo que ya se había escrito se pierde: se avisa en el texto)
  const restart = (stage: Stage, from: string) => {
    setPreset(from);
    setDraft((d) => (d ? { ...d, roles: d.roles.map((r) => (r.key === key ? newRole(data, d, stage, from, key!) : r)) } : d));
  };
  const baseText = baseEdit?.base === role.base ? baseEdit.text : (baseDoc.data?.body ?? "");
  const baseChanged = !!baseDoc.data?.editable && baseEdit?.base === role.base && baseEdit.text.trim() !== baseDoc.data.body.trim();
  const changed = roleChanged || look !== undefined || baseChanged;

  async function save() {
    if (!draft || !role) return;
    setSaving(true);
    try {
      // Primero las del agente base (si el equipo se vuelve a armar, ya las lleva)
      if (baseChanged) {
        await saveBaseAgent(role.base, baseText);
        await qc.invalidateQueries({ queryKey: ["base-agent", role.base] });
      }
      if (roleChanged) {
        // (si le cambió el nombre, lo que le devolvían o le pasaban le sigue llegando)
        const roles = renamed
          ? draft.roles.map((r) => ({ ...r, returnsTo: r.returnsTo === roleId ? role.id : r.returnsTo, passesTo: r.passesTo === roleId ? role.id : r.passesTo }))
          : draft.roles;
        const res = await saveTeam(draftToYaml({ ...draft, roles }));
        if (res.conflicts.length) toast.warning(tr("{length} archivo(s) de agentes no se tocaron porque los editaste a mano", { length: res.conflicts.length }));
      }
      // El aspecto va con el nombre del agente: si lo cambió, se lo lleva
      if (look !== undefined) await saveLook(role.id, look);
      else if (renamed && looks[roleId]) await saveLook(role.id, looks[roleId]);
      if (renamed && looks[roleId]) await saveLook(roleId, null);
      toast.success(creating ? tr("{id} se sumó al equipo", { id: role.id }) : tr("{id} guardado", { id: role.id }));
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof TeamSaveError && err.problems.length ? err.problems.join(" · ") : err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex max-h-[92vh] flex-col">
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="flex items-center gap-2 text-[17px] text-ink">
          {creating ? <UserPlus size={18} className="text-accent" aria-hidden /> : <UserCog size={18} className="text-accent" aria-hidden />}
          {creating ? tr("Nuevo agente ·") : tr("Editar agente ·")} {role.id || roleId}
        </DialogTitle>
        <DialogDescription className="text-ui text-ink-muted">
          {STAGE_LABEL[role.stage].title} · {tr("Cambiá cómo se ve en la oficina y todo lo que hace. Se guarda al tocar Guardar.")}
        </DialogDescription>
      </DialogHeader>
      <div className="grid min-h-0 flex-1 gap-0 overflow-auto md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] md:overflow-hidden">
        {/* Cómo se ve */}
        <section className="flex flex-col gap-3 border-line p-5 md:overflow-auto md:border-r" aria-label={tr("Apariencia")}>
          <h3 className="flex items-center gap-1.5 text-ui font-semibold text-ink">
            <Shirt size={15} className="text-accent" aria-hidden /> {tr("Apariencia")}
          </h3>
          <div className="flex flex-col items-center gap-3 rounded border border-line bg-surface p-3">
            <Preview pack={pack} look={shown} />
            <LookButtons onRandom={() => setLook(randomLook(atlas))} onReset={() => setLook(null)} />
          </div>
          <LookFields look={shown} atlas={atlas} onChange={change} />
        </section>
        {/* Todo lo del agente */}
        <section className="min-w-0 md:overflow-auto" aria-label={tr("El agente")}>
          {creating ? (
            // De dónde parte: la etapa y uno de los agentes de los packs (o en blanco)
            <div className="grid gap-3 border-b border-line px-5 py-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-meta text-ink-muted">
                {tr("Etapa")}
                <select className="h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink" value={role.stage} onChange={(e) => restart(e.target.value as Stage, "")}>
                  {(["plan", "task", "close", "publish"] as Stage[]).map((st) => (
                    <option key={st} value={st}>
                      {STAGE_LABEL[st].title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-meta text-ink-muted">
                {tr("Partir de")}
                <select className="h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink" value={preset} onChange={(e) => restart(role.stage, e.target.value)}>
                  <option value="">{tr("Un agente en blanco")}</option>
                  {presets.map((p) => (
                    <option key={presetKey(p)} value={presetKey(p)}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-meta text-ink-faint sm:col-span-2">{STAGE_LABEL[role.stage].hint} {tr("Cambiar la etapa o de qué agente parte vuelve a armarlo.")}</p>
            </div>
          ) : null}
          <RoleFields
            role={role}
            draft={draft}
            data={data}
            onChange={patchRole}
            stageField={!creating}
            beforePrompt={
              role.base ? (
                <div className="flex flex-col gap-1.5">
                  <span className="flex items-center gap-1.5 text-ui font-semibold text-ink">
                    <BookOpen size={15} className="text-accent" aria-hidden /> {tr("Instrucciones del agente base · {base}", { base: role.base })}
                  </span>
                  {baseDoc.isLoading ? (
                    <p className="text-meta text-ink-faint">{tr("Cargando…")}</p>
                  ) : baseDoc.error ? (
                    <p className="text-meta text-danger">{baseDoc.error instanceof Error ? baseDoc.error.message : String(baseDoc.error)}</p>
                  ) : (
                    <>
                      <Textarea
                        rows={14}
                        className="font-mono text-meta"
                        value={baseText}
                        readOnly={!baseDoc.data?.editable}
                        onChange={(e) => setBaseEdit({ base: role.base, text: e.target.value })}
                      />
                      <p className="text-meta text-ink-faint">
                        {!baseDoc.data?.editable
                          ? tr("Es un agente de opensoma: se puede leer, no cambiar. Lo tuyo va en las instrucciones propias, abajo.")
                          : baseDoc.data.pack
                            ? tr("Vienen del pack {pack}. Si las cambiás, cambian para todos los agentes que usan {base}, también en otros equipos.", { pack: baseDoc.data.pack, base: role.base })
                            : tr("Si las cambiás, cambian para todos los agentes que usan {base}.", { base: role.base })}
                      </p>
                    </>
                  )}
                </div>
              ) : null
            }
          />
        </section>
      </div>
      <DialogFooter className="m-0 flex items-center gap-2 border-t border-line px-5 py-3">
        {idTaken ? <span className="mr-auto text-meta text-danger">{tr("Ya hay un rol con ese nombre")}</span> : null}
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {tr("Cancelar")}
        </Button>
        <Button onClick={save} disabled={saving || !changed || idTaken || !role.id}>
          <Save aria-hidden /> {saving ? tr("Guardando…") : tr("Guardar")}
        </Button>
      </DialogFooter>
    </div>
  );
}
