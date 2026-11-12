"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { type ImportResult, type TeamBundleSummary, downloadTeam, importTeamFile } from "@/lib/api/team";
import { importPack } from "@/lib/api";
import { refreshAfterPackImport } from "@/components/packs/ImportPackDialog";
import { cn } from "@/lib/utils";
import { TOOL_NAMES as CATALOG_NAMES } from "@/lib/tools";
import { tr } from "@/i18n/text";

const TOOL_NAMES: Record<string, string> = { ...CATALOG_NAMES, ollama: tr("Ollama (local)") };

/**
 * Compartir equipos entre PCs: exportar a un archivo .soma-team.json (con sus skills y rules)
 * e importarlo en otro proyecto sin volver a armar nada.
 */
export function ExportTeamButton({ disabled, dirty }: { disabled?: boolean; dirty?: boolean }) {
  const [open, setOpen] = useState(false);
  const [withAssets, setWithAssets] = useState(true);
  const [busy, setBusy] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);

  async function download() {
    setBusy(true);
    try {
      const w = await downloadTeam(withAssets);
      setWarnings(w);
      toast.success(tr("Equipo exportado"));
      if (!w.length) setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="secondary" onClick={() => (setWarnings([]), setOpen(true))} disabled={disabled}>
        <Download aria-hidden /> {tr("Exportar")}
      </Button>
      <Dialog open={open} onOpenChange={(v) => !busy && setOpen(v)}>
        <DialogContent className="max-w-lg border border-line bg-popover shadow-float sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-medium text-ink">{tr("Exportar equipo")}</DialogTitle>
            <DialogDescription className="text-ui text-ink-muted">
              {tr("Un archivo para usar este equipo en otra PC u otro proyecto: se importa y queda listo.")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Choice checked={withAssets} onSelect={() => setWithAssets(true)} title={tr("Equipo + skills y rules (recomendado)")}>
              {tr("Incluye los agentes con sus skills, rules y lo que les asignan tus training packs. En la otra PC no hace falta instalar nada más.")}
            </Choice>
            <Choice checked={!withAssets} onSelect={() => setWithAssets(false)} title={tr("Solo el equipo")}>
              {tr("Roles, herramientas, flujo y límites. Las skills y rules tienen que estar instaladas en la otra PC.")}
            </Choice>
            <p className="text-meta text-ink-faint">
              {tr("Nunca se exportan secretos ni logins: en la otra PC se cargan en Integraciones.")}
              {dirty ? " " + tr("Se exporta lo último guardado.") : ""}
            </p>
            {warnings.length ? (
              <div className="rounded border border-warn bg-warn-tint p-3 text-meta text-warn" role="status">
                <p className="font-medium">{tr("Exportado, con estos avisos:")}</p>
                <ul className="mt-1 list-disc pl-4">
                  {warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
              {warnings.length ? tr("Cerrar") : tr("Cancelar")}
            </Button>
            <Button onClick={download} disabled={busy}>
              <Download aria-hidden /> {busy ? tr("Exportando…") : tr("Descargar archivo")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

const PACK_FILE = /\.(zip|rar)$/i;

/**
 * Un solo "Importar" en Armar equipo: un pack (.zip o .rar: agentes, skills, reglas y sus equipos listos, igual que en
 * Proyecto → Packs) o un equipo exportado de otra PC (.soma-team.json). Se reconoce por el archivo.
 */
export function ImportTeamButton({ hasTeam, onImported, variant = "secondary" }: { hasTeam: boolean; onImported: () => Promise<void>; variant?: "secondary" | "default" }) {
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [installing, setInstalling] = useState(false);
  const [bundle, setBundle] = useState<TeamBundleSummary | null>(null);
  const [fileName, setFileName] = useState("");
  const [overwrite, setOverwrite] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function installPack(file: File) {
    setInstalling(true);
    const id = toast.loading(tr("Instalando el pack {name}…", { name: file.name }));
    try {
      const pack = await importPack(file);
      refreshAfterPackImport(queryClient);
      await onImported();
      toast.success(tr("Pack {v1} instalado", { v1: pack.name ?? file.name }), {
        id,
        description: hasTeam ? tr("Sus agentes, skills y reglas ya están disponibles para tus roles.") : tr("Elegí uno de sus equipos listos o armá el tuyo con sus agentes."),
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err), { id });
    } finally {
      setInstalling(false);
    }
  }

  async function pick(file: File) {
    if (PACK_FILE.test(file.name)) return installPack(file);
    try {
      const data = JSON.parse(await file.text()) as TeamBundleSummary;
      if (data?.format !== "opensoma-team") throw new Error(tr("no es un equipo"));
      setFileName(file.name);
      setBundle(data);
      setResult(null);
      setOverwrite(false);
    } catch {
      toast.error(`${file.name} no es un pack (.zip o .rar) ni un equipo de opensoma (.soma-team.json)`);
    }
  }

  async function doImport() {
    if (!bundle) return;
    setBusy(true);
    try {
      const r = await importTeamFile(bundle, overwrite);
      setResult(r);
      toast.success(tr("Equipo {name} importado · {generated} archivo(s) de agentes generados", { name: r.name, generated: r.generated }));
      // El editor se recarga con el equipo nuevo: los pendientes quedan en un aviso que no se va solo
      const todo = [...new Set(r.warnings)];
      if (r.backup) todo.push(tr("Tu equipo anterior quedó en {backup}.", { backup: r.backup }));
      if (todo.length) toast.warning(tr("Para que el equipo corra en esta PC"), { description: todo.join("\n"), duration: Infinity, closeButton: true });
      await onImported();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const roles = bundle?.summary?.roles ?? [];
  const skills = Object.keys(bundle?.skills ?? {}).length;
  const rules = Object.keys(bundle?.rules ?? {}).length;

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".zip,.rar,.json,application/zip,application/x-rar-compressed,application/vnd.rar,application/json"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void pick(f);
        }}
      />
      <Button variant={variant} onClick={() => input.current?.click()} disabled={installing} title={tr("Un pack (.zip o .rar) o un equipo exportado de otra PC (.soma-team.json)")}>
        <Upload aria-hidden /> {installing ? tr("Instalando…") : tr("Importar")}
      </Button>
      <Dialog open={Boolean(bundle)} onOpenChange={(v) => !busy && !v && setBundle(null)}>
        <DialogContent className="max-w-xl border border-line bg-popover shadow-float sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-[15px] font-medium text-ink">{tr("Importar equipo:")} {bundle?.name}</DialogTitle>
            <DialogDescription className="text-ui text-ink-muted">
              {fileName}
              {bundle?.exportedAt ? " " + tr("· exportado el {v1}", { v1: new Date(bundle.exportedAt).toLocaleDateString() }) : ""}
            </DialogDescription>
          </DialogHeader>

          {result ? (
            <div className="flex flex-col gap-2 text-ui text-ink">
              <p>
                {tr("Listo:")} {result.roles.length} {tr("agentes generados para Claude Code, Codex, Cursor, OpenCode y Kiro.")}
                {result.backup ? <span className="text-ink-muted"> {tr("Tu equipo anterior quedó guardado en")} {result.backup}.</span> : null}
              </p>
              {result.warnings.length ? (
                <div className="rounded border border-warn bg-warn-tint p-3 text-meta text-warn">
                  <p className="font-medium">{tr("Para que corra en esta PC:")}</p>
                  <ul className="mt-1 list-disc pl-4">
                    {[...new Set(result.warnings)].map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <ul className="max-h-72 divide-y divide-line overflow-auto rounded border border-line">
                {roles.map((r) => (
                  <li key={r.id} className="px-3 py-2 text-meta">
                    <div className="flex items-center gap-2">
                      <span className="text-ui font-semibold text-ink">{r.id}</span>
                      <span className="text-ink-muted">{TOOL_NAMES[r.tool] ?? r.tool}</span>
                      {r.replicas > 1 ? <span className="text-accent-text">×{r.replicas} {tr("a la vez")}</span> : null}
                    </div>
                    {r.description ? <div className="text-ink-muted">{r.description}</div> : null}
                    {r.skills.length || r.rules.length ? (
                      <div className="text-ink-faint">
                        {tr("{n, plural, one {# skill} other {# skills}}", { n: r.skills.length })} · {tr("{n, plural, one {# rule} other {# rules}}", { n: r.rules.length })}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
              <p className="text-meta text-ink-muted">
                {bundle?.withAssets ? tr("Trae {skills} skill(s) y {rules} rule(s).", { skills, rules }) : tr("Trae solo el equipo: las skills y rules tienen que estar instaladas acá.")}
                {hasTeam ? " " + tr("Reemplaza tu equipo actual (se guarda una copia).") : ""}
              </p>
              {bundle?.withAssets ? (
                <label className="flex items-start gap-2 text-ui text-ink">
                  <input type="checkbox" className="mt-1" checked={overwrite} onChange={(e) => setOverwrite(e.target.checked)} />
                  <span>
                    {tr("Reemplazar mis skills y rules que tengan el mismo nombre")}
                    <span className="block text-meta text-ink-faint">{tr("Si no, se dejan las tuyas y se agregan solo las que faltan.")}</span>
                  </span>
                </label>
              ) : null}
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={() => setBundle(null)} disabled={busy}>
              {result ? tr("Cerrar") : tr("Cancelar")}
            </Button>
            {result ? null : (
              <Button onClick={doImport} disabled={busy}>
                <Upload aria-hidden /> {busy ? tr("Importando…") : tr("Importar y generar agentes")}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Choice({ checked, onSelect, title, children }: { checked: boolean; onSelect: () => void; title: string; children: React.ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-2 rounded border p-3", checked ? "border-accent bg-accent-tint" : "border-line")}>
      <input type="radio" className="mt-1" checked={checked} onChange={onSelect} />
      <span>
        <span className="block text-ui font-medium text-ink">{title}</span>
        <span className="block text-meta text-ink-muted">{children}</span>
      </span>
    </label>
  );
}
