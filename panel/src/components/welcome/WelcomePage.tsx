"use client";

import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Copy, Download, ExternalLink, KeyRound, Loader2, RefreshCw, SquareTerminal, UserRound, XCircle, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { ToolIcon } from "@/components/runs/ToolIcon";
import { useConsoles } from "@/components/consoles/ConsoleSessions";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Tool } from "@/types/run";
import { tr } from "@/i18n/text";

type ToolInfo = {
  id: string;
  name: string;
  status: "lista" | "sin-sesion" | "no-instalada";
  path: string | null;
  inPath: boolean;
  detail: string;
  install: string;
  login: string | null;
  docs: string;
  catalogStatus: "verificado" | "experimental" | "consola";
  /** Con qué cuenta está (correo, usuario o "clave de API"); null si la herramienta no lo dice. */
  account?: string | null;
};

type Overview = { tools: ToolInfo[]; project: { root: string; hasTeam: boolean } };

async function getOverview(): Promise<Overview> {
  // Bienvenida es donde se revisa la instalación: siempre el estado de ahora
  const res = await fetch("/api/onboarding?revisar=1", { cache: "no-store" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message ?? tr("No se pudo revisar"));
  return data;
}

async function act(tool: string, action: "install" | "login" | "clear") {
  const res = await fetch("/api/onboarding", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tool, action }) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message ?? tr("No se pudo"));
  return data as { ok: boolean; command?: string };
}

const STATUS = {
  lista: { icon: <CheckCircle2 size={12} className="text-ok" aria-hidden />, label: tr("Lista"), cls: "border-ok text-ok" },
  "sin-sesion": { icon: <AlertTriangle size={12} className="text-warn" aria-hidden />, label: tr("Falta iniciar sesión"), cls: "border-warn text-warn" },
  "no-instalada": { icon: <XCircle size={12} className="text-ink-faint" aria-hidden />, label: tr("No instalada"), cls: "border-line text-ink-muted" },
};

/**
 * Primeros pasos: qué herramientas de IA hay en esta PC y cómo dejarlas listas, y después armar el equipo y lanzar
 * la primera orden. opensoma la muestra la primera vez; se puede volver desde el menú.
 */
export function WelcomePage() {
  const q = useQuery({ queryKey: ["onboarding"], queryFn: getOverview, staleTime: 0 });
  const { openConsole } = useConsoles();
  const run = useMutation({
    mutationFn: ({ tool, action }: { tool: string; action: "install" | "login" | "clear" }) => act(tool, action),
    onSuccess: (r, v) => {
      if (v.action === "clear") q.refetch();
      else toast.success(tr("Se abrió una terminal con el comando. Seguí los pasos ahí y volvé."));
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  const ready = q.data?.tools.filter((t) => t.status === "lista").length ?? 0;
  // Solo las instaladas; si todavía no hay ninguna, las probadas (para instalar la primera). El catálogo completo,
  // con todas las que soporta opensoma, está en la pantalla de inicio de opensoma.
  const installed = q.data?.tools.filter((t) => t.status !== "no-instalada") ?? [];
  const shown = installed.length ? installed : (q.data?.tools ?? []).filter((t) => t.catalogStatus === "verificado");

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
        <header>
          <h1 className="text-[24px] font-semibold text-ink">{tr("Primeros pasos")}</h1>
          <p className="mt-1 text-ui text-ink-muted">
            {tr("opensoma pone a trabajar un equipo de agentes con las herramientas de IA que ya usás. Primero dejamos listas esas herramientas; después armás el equipo y le das una orden.")}
          </p>
        </header>

        <section aria-label={tr("Herramientas")} className="rounded-container border border-line bg-panel p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto text-[15px] font-semibold text-ink">{tr("1. Tus herramientas de IA")}</h2>
            <Button variant="secondary" size="sm" onClick={() => q.refetch()} disabled={q.isFetching}>
              {q.isFetching ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />} {tr("Volver a revisar")}
            </Button>
          </div>
          <p className="mt-1 text-meta text-ink-muted">
            {tr("Con una alcanza para empezar; con más de una, si a una se le acaba el uso o se le vence la sesión, el equipo sigue con otra. opensoma no guarda contraseñas: cada herramienta inicia sesión con tu cuenta, en su propia ventana.")}
            {installed.length ? " " + tr("Para instalar otra, mirá todas las que soporta opensoma en la pantalla de inicio de opensoma.") : null}
          </p>

          {q.isLoading ? (
            <p className="mt-4 flex items-center gap-2 text-ui text-ink-muted">
              <Loader2 size={14} className="animate-spin" aria-hidden /> {tr("Revisando cada herramienta (unos segundos)…")}
            </p>
          ) : q.isError ? (
            <p className="mt-4 text-ui text-danger">{String(q.error)}</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {shown.map((t) => {
                const s = STATUS[t.status];
                return (
                  <li key={t.id} className="rounded border border-line p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <ToolIcon tool={t.id as Tool} size={22} />
                      <span className="font-medium text-ink">{t.name}</span>
                      <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 text-meta", s.cls)}>
                        {s.icon}
                        {s.label}
                      </span>
                      <a href={t.docs} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-meta text-accent hover:underline">
                        {tr("qué es")} <ExternalLink size={12} aria-hidden />
                      </a>
                    </div>
                    {t.account ? (
                      <p className="mt-1 flex items-center gap-1.5 text-meta text-ink">
                        <UserRound size={13} className="shrink-0 text-ink-faint" aria-hidden />
                        <span className="text-ink-faint">{tr("Cuenta:")}</span> <span className="truncate font-medium">{t.account}</span>
                      </p>
                    ) : null}
                    <p className="mt-1 text-meta text-ink-muted">{t.detail}</p>
                    {t.path && !t.inPath ? <OutsidePath path={t.path} /> : null}
                    {t.path ? (
                      <div className="mt-2">
                        <Button size="sm" variant="ghost" onClick={() => openConsole(t.id as Tool, null)} title={tr("Su consola de siempre, en una pestaña: para iniciar sesión o probarla")}>
                          <SquareTerminal aria-hidden /> {tr("Abrir consola")}
                        </Button>
                      </div>
                    ) : null}
                    {t.status !== "lista" ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {t.status === "no-instalada" ? (
                          <>
                            <Button size="sm" onClick={() => run.mutate({ tool: t.id, action: "install" })}>
                              <Download aria-hidden /> {tr("Instalar")}
                            </Button>
                            <CopyButton text={t.install} />
                          </>
                        ) : (
                          <>
                            <Button size="sm" onClick={() => run.mutate({ tool: t.id, action: "login" })}>
                              <KeyRound aria-hidden /> {tr("Iniciar sesión")}
                            </Button>
                            {t.login ? <CopyButton text={t.login} /> : null}
                            {t.id === "claude-code" ? <span className="self-center text-meta text-ink-muted">{tr("En Claude Code: escribí /login adentro.")}</span> : null}
                            <Button size="sm" variant="ghost" onClick={() => run.mutate({ tool: t.id, action: "clear" })} title={tr("Ya volví a iniciar sesión")}>
                              {tr("Ya inicié sesión")}
                            </Button>
                          </>
                        )}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-label={tr("Equipo")} className="rounded-container border border-line bg-panel p-4">
          <h2 className="text-[15px] font-semibold text-ink">{tr("2. Tu equipo")}</h2>
          <p className="mt-1 text-ui text-ink-muted">
            {q.data?.project.hasTeam
              ? tr("Este proyecto ya tiene equipo. Podés revisarlo o cambiar qué herramienta usa cada rol.")
              : tr("Contale a la IA qué hace tu empresa y qué querés automatizar y te propone el equipo completo. También podés instalar un pack o armarlo a mano.")}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {!q.data?.project.hasTeam ? (
              <Link href="/teams/architect" className={buttonVariants({ size: "sm" })}>
                {tr("Armar con IA")}
              </Link>
            ) : null}
            <Link href="/teams?importar=1" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              {tr("Importar un equipo")}
            </Link>
            <Link href={q.data?.project.hasTeam ? "/sessions" : "/teams/build"} className={buttonVariants({ variant: "secondary", size: "sm" })}>
              {q.data?.project.hasTeam ? tr("Ver el equipo") : tr("Armar a mano")}
            </Link>
          </div>
        </section>

        <section aria-label={tr("Primera orden")} className="rounded-container border border-line bg-panel p-4">
          <h2 className="text-[15px] font-semibold text-ink">{tr("3. La primera orden")}</h2>
          <p className="mt-1 text-ui text-ink-muted">
            {tr("En Sesiones escribís qué querés y el equipo se pone a trabajar. Mientras tanto ves qué hace cada agente, podés tomar el control de uno y, al final, revisar el resultado y pedir cambios.")}
          </p>
          <div className="mt-3">
            <Link
              href="/sessions"
              aria-disabled={!ready || !q.data?.project.hasTeam}
              className={cn(buttonVariants({ size: "sm" }), (!ready || !q.data?.project.hasTeam) && "pointer-events-none opacity-50")}
            >
              {tr("Ir a Sesiones")}
            </Link>
            {!ready && q.data ? <span className="ml-3 text-meta text-ink-muted">{tr("Primero dejá lista al menos una herramienta.")}</span> : null}
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * Instalada en una carpeta que no está en el PATH (ej. Claude Code en ~/.local/bin): opensoma la usa igual.
 * Solo hace falta si la persona quiere escribir el comando en una terminal; el cambio lo aplica ella.
 */
function OutsidePath({ path }: { path: string }) {
  const win = /^[a-z]:\\/i.test(path);
  const dir = path.replace(/[\\/][^\\/]+$/, "");
  const command = win
    ? `[Environment]::SetEnvironmentVariable("Path", [Environment]::GetEnvironmentVariable("Path", "User") + ";${dir}", "User")`
    : tr("echo 'export PATH=\"{dir}:$PATH\"' >> ~/.profile", { dir });
  return (
    <div className="mt-2 rounded border border-line bg-surface-sunk px-3 py-2 text-meta text-ink-muted">
      <p>
        {tr("opensoma la encuentra y la usa sin problema. Solo si querés escribir su nombre en una terminal, agregá su carpeta al PATH (")}<code className="font-mono">{dir}</code>{tr("): copiá el comando, pegalo en")} {win ? "PowerShell" : tr("una terminal")} {tr("y abrí una terminal nueva.")}
      </p>
      <div className="mt-1">
        <CopyButton text={command} label={tr("Copiar comando para el PATH")} />
      </div>
    </div>
  );
}

function CopyButton({ text, label = tr("Copiar comando") }: { text: string; label?: string }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      title={text}
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        toast.success(tr("Comando copiado"));
      }}
    >
      <Copy aria-hidden /> {label}
    </Button>
  );
}
