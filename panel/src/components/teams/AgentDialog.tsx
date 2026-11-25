"use client";

import { useEffect, useMemo, useState } from "react";
import { Save, Shirt, UserCog } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RoleFields } from "@/components/team/TeamEditor";
import { LookButtons, LookFields, Preview, randomLook } from "@/components/office/LookEditor";
import { TeamSaveError, saveTeam } from "@/lib/api/team";
import { useOfficeLooks } from "@/lib/hooks/office-style";
import { loadLightPack, resolveLook, type LightArt, type Look } from "@/lib/office/people";
import { STAGE_LABEL, type RoleDraft, type TeamDraft, draftFromEditor, draftToYaml } from "@/lib/team-draft";
import type { TeamEditorData } from "@/types/team";
import { tr } from "@/i18n/text";

/**
 * **Editar un agente** desde Equipos, en una ventana: a la izquierda cómo se ve en la oficina (la misma persona del
 * juego, con todo para vestirla) y a la derecha todo lo del agente (lo mismo que su ficha en Armar equipo). Nada se
 * guarda hasta «Guardar»: el agente con el resto del equipo (`saveTeam`) y su aspecto en el proyecto (`/api/office/looks`).
 */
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

function AgentForm({ data, roleId, onClose, onSaved }: { data: TeamEditorData; roleId: string; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState<TeamDraft | null>(() => draftFromEditor(data, data.projectName));
  const start = useMemo(() => draft?.roles.find((r) => r.id === roleId) ?? null, [draft, roleId]);
  // (la clave del rol no cambia aunque se le cambie el nombre)
  const [key] = useState(() => start?.key ?? null);
  const [original] = useState(() => JSON.stringify(start));
  const role = draft?.roles.find((r) => r.key === key) ?? null;
  const { looks, save: saveLook } = useOfficeLooks();
  const [pack, setPack] = useState<LightArt | null>(null);
  // El aspecto que se va eligiendo: undefined = no se tocó; null = volver al que le toca
  const [look, setLook] = useState<Partial<Look> | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadLightPack().then((p) => alive && setPack(p));
    return () => {
      alive = false;
    };
  }, []);
  if (!draft || !role) return <p className="p-6 text-ui text-danger">{tr("No se encontró ese agente en el equipo")}</p>;

  const atlas = pack?.atlas.personas ?? null;
  // El aspecto por defecto sale del orden del rol en el equipo, como en la oficina
  const index = Math.max(0, data.order.indexOf(roleId));
  const shown: Look = resolveLook(look === undefined ? looks[roleId] : look, roleId, index, atlas);
  const change = (patch: Partial<Look>) => setLook({ ...shown, ...patch });
  const patchRole = (patch: Partial<RoleDraft>) => setDraft((d) => (d ? { ...d, roles: d.roles.map((r) => (r.key === key ? { ...r, ...patch } : r)) } : d));
  const idTaken = draft.roles.some((r) => r.key !== key && r.id === role.id);
  const roleChanged = JSON.stringify(role) !== original;
  const renamed = role.id !== roleId;
  const changed = roleChanged || look !== undefined;

  async function save() {
    if (!draft || !role) return;
    setSaving(true);
    try {
      if (roleChanged) {
        // (si le cambió el nombre, las devoluciones que iban a él siguen yendo a él)
        const roles = renamed ? draft.roles.map((r) => (r.returnsTo === roleId ? { ...r, returnsTo: role.id } : r)) : draft.roles;
        const res = await saveTeam(draftToYaml({ ...draft, roles }));
        if (res.conflicts.length) toast.warning(tr("{length} archivo(s) de agentes no se tocaron porque los editaste a mano", { length: res.conflicts.length }));
      }
      // El aspecto va con el nombre del agente: si lo cambió, se lo lleva
      if (look !== undefined) await saveLook(role.id, look);
      else if (renamed && looks[roleId]) await saveLook(role.id, looks[roleId]);
      if (renamed && looks[roleId]) await saveLook(roleId, null);
      toast.success(tr("{id} guardado", { id: role.id }));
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
          <UserCog size={18} className="text-accent" aria-hidden /> {tr("Editar agente ·")} {role.id || roleId}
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
          <RoleFields role={role} draft={draft} data={data} onChange={patchRole} />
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
