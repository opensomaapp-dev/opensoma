"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Save, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { slug } from "@/components/packs/NewPackDialog";
import { type Pack, updatePack } from "@/lib/api";
import { tr } from "@/i18n/text";

/**
 * **Editar pack**: solo los datos del pack (para qué sirve, su especialidad, la versión y las novedades). Lo que trae
 * —agentes, skills, reglas y plantillas— se arma en la pantalla del pack. El nombre no se cambia: es su carpeta.
 */
export function PackEditDialog({ pack, open, onOpenChange }: { pack: Pack; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(600px,calc(100vw-2rem))] max-w-none gap-0 p-0 sm:max-w-none">
        {open ? <Form pack={pack} onClose={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Form({ pack, onClose }: { pack: Pack; onClose: () => void }) {
  const qc = useQueryClient();
  const [description, setDescription] = useState(pack.description);
  const [area, setArea] = useState(pack.area);
  const [version, setVersion] = useState(pack.version);
  const [note, setNote] = useState(pack.note);
  const [saving, setSaving] = useState(false);
  const changed = description !== pack.description || area !== pack.area || version !== pack.version || note !== pack.note;

  async function save() {
    setSaving(true);
    try {
      await updatePack(pack.id, { description: description.trim(), area: slug(area), version: version.trim().replace(/^v/i, ""), note });
      qc.invalidateQueries({ queryKey: ["pack", pack.id] });
      qc.invalidateQueries({ queryKey: ["packs"] });
      toast.success(tr("Pack guardado"));
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr("No se pudo guardar el pack. Reintentar"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col">
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="flex items-center gap-2 text-[17px] text-ink">
          <Settings2 size={18} className="text-accent" aria-hidden /> {tr("Editar pack ·")} {pack.name}
        </DialogTitle>
        <DialogDescription className="text-ui text-ink-muted">{tr("Los datos del pack. Sus agentes, skills, reglas y plantillas se arman en su pantalla.")}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4 px-5 py-4">
        <label className="flex flex-col gap-1 text-ui font-medium text-ink">
          {tr("¿Para qué sirve?")}
          <Textarea rows={3} autoFocus value={description} onChange={(e) => setDescription(e.target.value)} />
          <span className="text-meta font-normal text-ink-faint">{tr("En una o dos líneas. Se ve en la tarjeta del pack.")}</span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-ui font-medium text-ink">
            {tr("Especialidad (opcional)")}
            <Input value={area} onChange={(e) => setArea(e.target.value)} placeholder={tr("Ej.: ventas, legal, backend")} />
          </label>
          <label className="flex flex-col gap-1 text-ui font-medium text-ink">
            {tr("Versión")}
            <Input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="0.1" />
          </label>
        </div>
        <label className="flex flex-col gap-1 text-ui font-medium text-ink">
          {tr("Novedades (opcional)")}
          <Textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} />
          <span className="text-meta font-normal text-ink-faint">{tr("Qué cambió en esta versión, para quien reciba el pack.")}</span>
        </label>
      </div>
      <DialogFooter className="m-0 flex items-center gap-2 border-t border-line px-5 py-3">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {tr("Cancelar")}
        </Button>
        <Button variant="primary" onClick={save} disabled={saving || !changed}>
          <Save aria-hidden /> {saving ? tr("Guardando…") : tr("Guardar")}
        </Button>
      </DialogFooter>
    </div>
  );
}
