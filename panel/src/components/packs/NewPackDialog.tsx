"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Copy, FilePlus2, PackagePlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type Pack, createPack } from "@/lib/api";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

/** El nombre con el que se guarda un pack (o un agente, una skill…): minúsculas, sin acentos y con guiones. */
export function slug(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const STEPS = [() => tr("Qué es"), () => tr("Cómo arranca"), () => tr("Listo")];

/**
 * **Nuevo pack**, en tres pasos cortos: cómo se llama y para qué sirve; si arranca vacío o con todo lo de otro pack
 * (para hacer una variante); y el resumen antes de crearlo. Al crearlo se entra al pack para completarlo.
 */
export function NewPackDialog({ open, onOpenChange, packs, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; packs: Pack[]; onCreated: (p: Pack) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(640px,calc(100vw-2rem))] max-w-none gap-0 p-0 sm:max-w-none">
        {open ? <Steps packs={packs} onClose={() => onOpenChange(false)} onCreated={onCreated} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Steps({ packs, onClose, onCreated }: { packs: Pack[]; onClose: () => void; onCreated: (p: Pack) => void }) {
  const qc = useQueryClient();
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [area, setArea] = useState("");
  const [from, setFrom] = useState("");
  const [saving, setSaving] = useState(false);
  const name = slug(title);
  const taken = packs.some((p) => p.name === name);
  const source = packs.find((p) => p.id === from) ?? null;
  const areas = [...new Set(packs.map((p) => p.area).filter(Boolean))];
  const okFirst = Boolean(name) && !taken;

  async function create() {
    setSaving(true);
    try {
      const pack = await createPack({
        name,
        description: description.trim(),
        area: slug(area),
        version: "0.1",
        note: "",
        profile: "",
        owner: "",
        kind: "training-pack",
        requires: [],
        contains: ["skills", "rules", "templates"],
        notContains: [],
        skills: [],
        rules: [],
        bindings: {},
        ...(from ? { from } : {}),
      });
      qc.invalidateQueries({ queryKey: ["packs"] });
      toast.success(tr("Pack {name} creado", { name: pack.name }));
      onClose();
      onCreated(pack);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr("No se pudo crear el pack. Reintentar"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col">
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="flex items-center gap-2 text-[17px] text-ink">
          <PackagePlus size={18} className="text-accent" aria-hidden /> {tr("Nuevo pack")}
        </DialogTitle>
        <DialogDescription className="text-ui text-ink-muted">{tr("Un pack junta los agentes de un oficio con lo que saben hacer.")}</DialogDescription>
        <ol className="mt-2 flex items-center gap-2" aria-label={tr("Pasos")}>
          {STEPS.map((label, i) => (
            <li key={i} className={cn("flex items-center gap-1.5 text-meta", i === step ? "font-medium text-ink" : i < step ? "text-accent-text" : "text-ink-faint")} aria-current={i === step ? "step" : undefined}>
              <span className={cn("inline-flex size-5 items-center justify-center rounded-full border text-[11px] tabular-nums", i === step ? "border-accent bg-accent text-white" : i < step ? "border-accent text-accent-text" : "border-line-strong")}>
                {i < step ? <Check size={11} aria-hidden /> : i + 1}
              </span>
              {label()}
              {i < STEPS.length - 1 ? <span className="mx-1 h-px w-6 bg-line-strong" aria-hidden /> : null}
            </li>
          ))}
        </ol>
      </DialogHeader>

      <div className="flex min-h-[250px] flex-col gap-4 px-5 py-4">
        {step === 0 ? (
          <>
            <label className="flex flex-col gap-1 text-ui font-medium text-ink">
              {tr("¿Cómo se llama?")}
              <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr("Ej.: Atención al cliente")} />
              <span className={cn("text-meta font-normal", taken ? "text-danger" : "text-ink-faint")}>
                {taken ? tr("Ya hay un pack con ese nombre.") : name ? tr("Se guarda como {name}.", { name }) : tr("Un nombre corto: el oficio o el tipo de trabajo.")}
              </span>
            </label>
            <label className="flex flex-col gap-1 text-ui font-medium text-ink">
              {tr("¿Para qué sirve?")}
              <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={tr("Ej.: Responde consultas de clientes, deriva reclamos y arma el resumen del día.")} />
              <span className="text-meta font-normal text-ink-faint">{tr("En una o dos líneas. Se ve en la tarjeta del pack.")}</span>
            </label>
            <label className="flex flex-col gap-1 text-ui font-medium text-ink">
              {tr("Especialidad (opcional)")}
              <Input list="pack-areas" value={area} onChange={(e) => setArea(e.target.value)} placeholder={tr("Ej.: ventas, legal, backend")} />
              <datalist id="pack-areas">
                {areas.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
              <span className="text-meta font-normal text-ink-faint">{tr("Una palabra que diga de qué área es. Sirve para ordenar cuando tenés varios packs.")}</span>
            </label>
          </>
        ) : step === 1 ? (
          <>
            <p className="text-ui text-ink-muted">{tr("¿Con qué arranca el pack? Después podés sumar, cambiar o sacar lo que quieras.")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Choice active={!from} icon={FilePlus2} title={tr("Vacío")} text={tr("Creás vos los agentes, las skills y las reglas.")} onClick={() => setFrom("")} />
              <Choice
                active={Boolean(from)}
                disabled={!packs.length}
                icon={Copy}
                title={tr("Con lo de otro pack")}
                text={packs.length ? tr("Copia sus agentes, skills, reglas y plantillas, para hacer una variante.") : tr("Todavía no tenés otro pack para copiar.")}
                onClick={() => setFrom(from || packs[0]?.id || "")}
              />
            </div>
            {from ? (
              <label className="flex flex-col gap-1 text-ui font-medium text-ink">
                {tr("¿De cuál?")}
                <select className="h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink" value={from} onChange={(e) => setFrom(e.target.value)}>
                  {packs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {tr("{n} agentes", { n: p.agents.length })}, {tr("{n} skills", { n: p.skills.length })}
                    </option>
                  ))}
                </select>
                <span className="text-meta font-normal text-ink-faint">{tr("Es una copia: lo que cambies en el nuevo no toca al otro.")}</span>
              </label>
            ) : null}
          </>
        ) : (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-ui">
            <dt className="text-ink-muted">{tr("Nombre")}</dt>
            <dd className="font-medium text-ink">{name}</dd>
            <dt className="text-ink-muted">{tr("Para qué sirve")}</dt>
            <dd className="text-ink">{description.trim() || <span className="text-ink-faint">{tr("Sin descripción (la podés poner después)")}</span>}</dd>
            {area.trim() ? (
              <>
                <dt className="text-ink-muted">{tr("Especialidad")}</dt>
                <dd className="text-ink">{slug(area)}</dd>
              </>
            ) : null}
            <dt className="text-ink-muted">{tr("Arranca")}</dt>
            <dd className="text-ink">
              {source
                ? tr("Con lo de {name}: {a} agentes, {s} skills, {r} reglas y {t} plantillas", { name: source.name, a: source.agents.length, s: source.skills.length, r: source.rules.length, t: source.templates.length })
                : tr("Vacío")}
            </dd>
            <dt className="col-span-2 mt-2 text-meta text-ink-faint">{tr("Al crearlo entrás al pack para sumarle agentes, skills, reglas y plantillas.")}</dt>
          </dl>
        )}
      </div>

      <DialogFooter className="m-0 flex items-center gap-2 border-t border-line px-5 py-3">
        <Button variant="ghost" onClick={step ? () => setStep(step - 1) : onClose} disabled={saving} className="mr-auto">
          {step ? (
            <>
              <ArrowLeft aria-hidden /> {tr("Atrás")}
            </>
          ) : (
            tr("Cancelar")
          )}
        </Button>
        {step < 2 ? (
          <Button variant="primary" onClick={() => setStep(step + 1)} disabled={!okFirst}>
            {tr("Seguir")} <ArrowRight aria-hidden />
          </Button>
        ) : (
          <Button variant="primary" onClick={create} disabled={saving || !okFirst}>
            <PackagePlus aria-hidden /> {saving ? tr("Creando…") : tr("Crear pack")}
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}

function Choice({ active, disabled, icon: Icon, title, text, onClick }: { active: boolean; disabled?: boolean; icon: typeof Copy; title: string; text: string; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex flex-col gap-1 rounded-container border p-4 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        active ? "border-accent bg-accent-tint" : "border-line bg-surface hover:border-line-strong",
      )}
    >
      <span className="flex items-center gap-2 text-ui font-semibold text-ink">
        <Icon size={16} className="text-accent" aria-hidden /> {title}
      </span>
      <span className="text-meta text-ink-muted">{text}</span>
    </button>
  );
}
