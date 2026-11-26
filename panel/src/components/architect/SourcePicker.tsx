"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, FileText, Loader2, PenLine, Plug } from "lucide-react";
import { toast } from "sonner";
import { IntegrationIcon } from "@/components/team/IntegrationIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type CatalogTool, getToolsCatalog, saveConnections, startToolLogin } from "@/lib/api/team";
import type { McpYaml } from "@/types/team";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

/** De dónde sale lo que hay que hacer: lo cuenta la persona, está en un documento o en un servicio (con su link). */
export type Source = { kind: "texto" | "documento" | "servicio"; service: string | null; link: string };

/** Los servicios donde suele estar escrito un proyecto: los que se ofrecen primero. */
const USUAL = ["notion", "atlassian", "linear", "google-drive", "google-docs", "github"];

const PLACEHOLDER: Record<string, string> = {
  notion: "https://www.notion.so/…",
  atlassian: "https://tu-empresa.atlassian.net/…",
  linear: "https://linear.app/…",
  "google-drive": "https://drive.google.com/…",
  "google-docs": "https://docs.google.com/document/…",
  github: "https://github.com/…",
};

/** Cómo se guarda una conexión del catálogo (la misma definición que usan los equipos). */
function definition(c: CatalogTool): McpYaml {
  const s = c.server;
  if (s.command) return { command: s.command, args: s.args ?? [], ...(s.env && Object.keys(s.env).length ? { env: s.env } : {}) };
  return { url: s.url, ...(s.headers && Object.keys(s.headers).length ? { headers: s.headers } : {}), ...(s.auth ? { auth: s.auth } : {}) };
}

/**
 * **¿De dónde sale lo que hay que hacer?** El primer paso de Armar con IA. Si el proyecto está en Notion, Jira, un
 * Drive…, se elige el servicio y se pega el link: el arquitecto lo lee entero. Si el servicio todavía no está
 * conectado, se conecta acá mismo (queda guardado en las conexiones del proyecto, Configuración → Integraciones) sin
 * salir de la pantalla: el login se abre aparte y esto se entera solo cuando termina.
 */
export function SourcePicker({ value, onChange, documents }: { value: Source; onChange: (s: Source) => void; documents: React.ReactNode }) {
  const qc = useQueryClient();
  const tools = useQuery({ queryKey: ["tools-catalog"], queryFn: getToolsCatalog, staleTime: 15_000 });
  const [waiting, setWaiting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const catalog = tools.data?.catalog ?? [];
  const connections = tools.data?.connections ?? {};
  const usual = USUAL.map((n) => catalog.find((c) => c.name === n)).filter((c): c is CatalogTool => Boolean(c));
  // También las que el proyecto ya tiene conectadas, aunque no sean de las de siempre
  const extra = catalog.filter((c) => connections[c.name] && !USUAL.includes(c.name));
  const services = [...usual, ...extra];
  const chosen = value.kind === "servicio" && value.service ? catalog.find((c) => c.name === value.service) : undefined;

  const status = (c: CatalogTool): "ready" | "login" | "key" | "tool" => {
    const def = connections[c.name];
    if (c.login === "tool") return "tool";
    if (c.login) return def && tools.data?.oauth[c.name]?.connected ? "ready" : "login";
    if (c.secrets.length) return def && c.secrets.every((s) => tools.data?.secretsSet[s.name]) ? "ready" : "key";
    return def ? "ready" : "login";
  };

  // Mientras el login está abierto aparte, se mira cada tanto si ya quedó conectado (y se avisa al terminar)
  useEffect(() => {
    if (!waiting) return;
    const started = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - started > 15 * 60_000) return setWaiting(null);
      const fresh = await qc.fetchQuery({ queryKey: ["tools-catalog"], queryFn: getToolsCatalog, staleTime: 0 }).catch(() => null);
      if (fresh?.oauth[waiting]?.connected) {
        toast.success(tr("{title} conectado: el arquitecto lo va a poder leer", { title: fresh.catalog.find((c) => c.name === waiting)?.title ?? waiting }));
        setWaiting(null);
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [waiting, qc]);

  async function connect(c: CatalogTool) {
    setBusy(true);
    try {
      // Primero queda en las conexiones del proyecto (si no estaba), después se inicia sesión
      if (!connections[c.name]) {
        await saveConnections({ ...connections, [c.name]: definition(c) });
        await qc.invalidateQueries({ queryKey: ["tools-catalog"] });
      }
      if (c.login === true) {
        const inStudio = typeof window !== "undefined" && Boolean(window.studio);
        const { authorizeUrl } = await startToolLogin(c.name, inStudio);
        // Siempre aparte: así no se pierde lo que ya escribiste en esta pantalla
        window.open(authorizeUrl, "_blank");
        setWaiting(c.name);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const pick = (kind: Source["kind"], service: string | null = null) => onChange({ kind, service, link: kind === value.kind && service === value.service ? value.link : "" });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={tr("De dónde sale lo que hay que hacer")}>
        <Choice on={value.kind === "texto"} onClick={() => pick("texto")} icon={<PenLine size={15} aria-hidden />} label={tr("Lo cuento acá")} />
        <Choice on={value.kind === "documento"} onClick={() => pick("documento")} icon={<FileText size={15} aria-hidden />} label={tr("En un documento")} />
        {services.map((c) => (
          <Choice key={c.name} on={value.kind === "servicio" && value.service === c.name} onClick={() => pick("servicio", c.name)} icon={<IntegrationIcon name={c.name} size={16} />} label={c.title} />
        ))}
      </div>

      {value.kind === "documento" ? documents : null}

      {chosen ? (
        <div className="flex flex-col gap-2.5 rounded border border-line bg-surface p-3">
          {(() => {
            const st = status(chosen);
            if (st === "ready" || st === "tool")
              return (
                <p className="flex items-center gap-1.5 text-meta text-ok">
                  <CheckCircle2 size={14} aria-hidden /> {st === "ready" ? tr("{title} está conectado.", { title: chosen.title }) : tr("{title} se conecta desde cada herramienta: el arquitecto lo usa con tu sesión.", { title: chosen.title })}
                </p>
              );
            if (st === "key")
              return (
                <p className="text-meta text-warn">
                  {tr("{title} necesita una clave. Cargala una vez en", { title: chosen.title })}{" "}
                  <Link href="/integrations" className="text-accent hover:underline">
                    {tr("Configuración → Integraciones")}
                  </Link>{" "}
                  {tr("y volvé acá.")}
                </p>
              );
            return (
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 text-meta text-ink-muted">{tr("{title} todavía no está conectado: conectalo para que el arquitecto pueda leerlo.", { title: chosen.title })}</p>
                {waiting === chosen.name ? (
                  <span className="inline-flex items-center gap-1.5 text-meta text-ink-muted">
                    <Loader2 size={14} className="animate-spin" aria-hidden /> {tr("Esperando que inicies sesión…")}
                  </span>
                ) : (
                  <Button size="sm" variant="primary" onClick={() => connect(chosen)} disabled={busy}>
                    <Plug aria-hidden /> {tr("Conectar {title}", { title: chosen.title })}
                  </Button>
                )}
              </div>
            );
          })()}
          <label className="flex flex-col gap-1 text-meta text-ink-muted">
            {tr("Link de la página, el tablero o la carpeta")}
            <Input value={value.link} onChange={(e) => onChange({ ...value, link: e.target.value })} placeholder={PLACEHOLDER[chosen.name] ?? "https://…"} inputMode="url" />
          </label>
          <p className="text-meta text-ink-faint">{tr("El arquitecto lo lee entero (con sus subpáginas) y se lo deja a los agentes que trabajen con eso.")}</p>
        </div>
      ) : null}

      {value.kind === "servicio" && !chosen ? null : (
        <p className="text-meta text-ink-faint">
          {tr("¿Está en otro lado?")}{" "}
          <Link href="/integrations" className="text-accent hover:underline">
            {tr("Conectá cualquier servicio en Configuración → Integraciones")}
          </Link>
        </p>
      )}
    </div>
  );
}

function Choice({ on, onClick, icon, label }: { on: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn("inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-ui transition-colors", on ? "border-accent bg-accent-tint text-ink" : "border-line-strong bg-surface text-ink hover:bg-surface-hover")}
    >
      {icon} {label}
    </button>
  );
}
