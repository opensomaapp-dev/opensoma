"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Copy, FilePlus2, Sparkles, UsersRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type InstalledTeam, createTeam } from "@/lib/api/teams";
import { slug } from "@/lib/md-doc";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

const STEPS = [() => tr("Qué es"), () => tr("Cómo arranca"), () => tr("Listo")];
type Start = "empty" | "copy" | "ai";

/**
 * **Nuevo equipo**, en tres pasos cortos: cómo se llama y para qué sirve; si arranca con dos agentes de ejemplo, como
 * copia de otro equipo (para hacer una variante) o lo arma la IA; y el resumen antes de crearlo. El equipo nuevo queda
 * como el por defecto, para completarlo. «Con IA» lleva a Armar con IA.
 */
export function NewTeamDialog({ open, onOpenChange, teams, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; teams: InstalledTeam[]; onCreated: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[min(680px,calc(100vw-2rem))] max-w-none gap-0 p-0 sm:max-w-none">
        {open ? <Steps teams={teams.filter((t) => !t.error)} onClose={() => onOpenChange(false)} onCreated={onCreated} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Steps({ teams, onClose, onCreated }: { teams: InstalledTeam[]; onClose: () => void; onCreated: () => void }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [start, setStart] = useState<Start>("empty");
  const [from, setFrom] = useState(teams[0]?.name ?? "");
  const [saving, setSaving] = useState(false);
  const name = slug(title);
  const taken = teams.some((t) => t.name === name);
  const ok = Boolean(name) && !taken;

  async function create() {
    setSaving(true);
    try {
      const r = await createTeam({ name, description: description.trim(), ...(start === "copy" && from ? { from } : {}) });
      toast.success(tr("Equipo {name} creado", { name: r.name }));
      if (r.conflicts.length) toast.warning(tr("{length} archivo(s) de agentes no se tocaron porque los editaste a mano", { length: r.conflicts.length }));
      onCreated();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr("No se pudo crear el equipo. Reintentar"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col">
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="flex items-center gap-2 text-[17px] text-ink">
          <UsersRound size={18} className="text-accent" aria-hidden /> {tr("Nuevo equipo")}
        </DialogTitle>
        <DialogDescription className="text-ui text-ink-muted">{tr("Un equipo son sus agentes y lo que saben hacer: sus skills, reglas y plantillas.")}</DialogDescription>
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
                {taken ? tr("Ya hay un equipo con ese nombre.") : name ? tr("Se guarda como {name}.", { name }) : tr("Un nombre corto: el oficio o el tipo de trabajo.")}
              </span>
            </label>
            <label className="flex flex-col gap-1 text-ui font-medium text-ink">
              {tr("¿Para qué sirve?")}
              <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder={tr("Ej.: Responde consultas de clientes, deriva reclamos y arma el resumen del día.")} />
              <span className="text-meta font-normal text-ink-faint">{tr("En una o dos líneas. Se ve en la lista de equipos.")}</span>
            </label>
          </>
        ) : step === 1 ? (
          <>
            <p className="text-ui text-ink-muted">{tr("¿Con qué arranca el equipo? Después podés sumar, cambiar o sacar lo que quieras.")}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Choice active={start === "empty"} icon={FilePlus2} title={tr("De cero")} text={tr("Dos agentes de ejemplo (uno reparte el trabajo, otro lo hace) para que los completes.")} onClick={() => setStart("empty")} />
              <Choice
                active={start === "copy"}
                disabled={!teams.length}
                icon={Copy}
                title={tr("Copia de otro")}
                text={teams.length ? tr("Sus agentes con todo lo que usan, para hacer una variante.") : tr("Todavía no tenés otro equipo para copiar.")}
                onClick={() => setStart("copy")}
              />
              <Choice active={start === "ai"} icon={Sparkles} title={tr("Con IA")} text={tr("Contás qué hace tu empresa y qué querés automatizar, y la IA te propone el equipo.")} onClick={() => setStart("ai")} />
            </div>
            {start === "copy" ? (
              <label className="flex flex-col gap-1 text-ui font-medium text-ink">
                {tr("¿De cuál?")}
                <select className="h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink" value={from} onChange={(e) => setFrom(e.target.value)}>
                  {teams.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name} · {tr("{n, plural, one {# agente} other {# agentes}}", { n: t.roles })}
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
            <dt className="text-ink-muted">{tr("Arranca")}</dt>
            <dd className="text-ink">{start === "copy" ? tr("Como copia de {name}", { name: from }) : tr("De cero, con dos agentes de ejemplo")}</dd>
            <dt className="col-span-2 mt-2 text-meta text-ink-faint">{tr("Queda como el equipo por defecto, para que le sumes agentes, skills, reglas y plantillas. Los otros siguen instalados.")}</dt>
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
        {step === 1 && start === "ai" ? (
          <Button
            variant="primary"
            onClick={() => {
              onClose();
              router.push("/teams/architect");
            }}
          >
            <Sparkles aria-hidden /> {tr("Ir a Armar con IA")}
          </Button>
        ) : step < 2 ? (
          <Button variant="primary" onClick={() => setStep(step + 1)} disabled={!ok || (step === 1 && start === "copy" && !from)}>
            {tr("Seguir")} <ArrowRight aria-hidden />
          </Button>
        ) : (
          <Button variant="primary" onClick={create} disabled={saving || !ok}>
            <UsersRound aria-hidden /> {saving ? tr("Creando…") : tr("Crear equipo")}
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
        "flex flex-col gap-1 rounded-container border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50",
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
