"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, Loader2, Plug } from "lucide-react";
import { toast } from "sonner";
import { IntegrationIcon } from "@/components/team/IntegrationIcon";
import { Button } from "@/components/ui/button";
import { type CatalogTool, getToolsCatalog, saveConnections, startToolLogin } from "@/lib/api/team";
import { type ProposalDetail, answerQuestions } from "@/lib/api/architect";
import type { McpYaml } from "@/types/team";
import { tr } from "@/i18n/text";

/** Cómo se guarda una conexión del catálogo (la misma definición que usan los equipos). */
function definition(c: CatalogTool): McpYaml {
  const s = c.server;
  if (s.command) return { command: s.command, args: s.args ?? [], ...(s.env && Object.keys(s.env).length ? { env: s.env } : {}) };
  return { url: s.url, ...(s.headers && Object.keys(s.headers).length ? { headers: s.headers } : {}), ...(s.auth ? { auth: s.auth } : {}) };
}

/**
 * **El arquitecto necesita acceso.** La persona pegó en el pedido un link de un servicio (Notion, Jira…) que el proyecto
 * no tiene conectado, o cuya sesión venció. Se conecta acá con un toque (queda en Configuración → Integraciones para
 * siempre: no se vuelve a pedir) y, en cuanto queda conectado, el arquitecto sigue solo. También puede seguir sin leerlo.
 */
export function AccessPanel({ id, d, onChange }: { id: string; d: ProposalDetail; onChange: () => void }) {
  const qc = useQueryClient();
  const access = d.state.access ?? [];
  const tools = useQuery({ queryKey: ["tools-catalog"], queryFn: getToolsCatalog, staleTime: 5_000 });
  const [waiting, setWaiting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const catalog = tools.data?.catalog ?? [];
  const connections = tools.data?.connections ?? {};

  const status = (name: string): "ready" | "login" | "key" | "unknown" => {
    const c = catalog.find((x) => x.name === name);
    if (!c) return "unknown";
    const def = connections[c.name];
    if (c.login === "tool") return def ? "ready" : "login";
    if (c.login) return def && tools.data?.oauth[c.name]?.connected ? "ready" : "login";
    if (c.secrets.length) return def && c.secrets.every((s) => tools.data?.secretsSet[s.name]) ? "ready" : "key";
    return def ? "ready" : "login";
  };
  const allReady = Boolean(tools.data) && access.length > 0 && access.every((a) => status(a.service) === "ready");

  const go = useMutation({
    mutationFn: () => answerQuestions(id, {}),
    onSuccess: () => onChange(),
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });
  // En cuanto queda todo conectado, el arquitecto sigue solo (sin otro toque). Si ya estaba conectado y aun así no pudo
  // abrirlo (la página no es de tu cuenta, un link de otra web), no sigue solo: espera «Reintentar».
  const sent = useRef(false);
  const [readyAtStart, setReadyAtStart] = useState<boolean | null>(null);
  if (tools.data && readyAtStart === null) setReadyAtStart(allReady);
  useEffect(() => {
    if (!allReady || sent.current || readyAtStart !== false) return;
    sent.current = true;
    toast.success(tr("Conectado: el arquitecto sigue"));
    go.mutate();
  }, [allReady, go, readyAtStart]);

  // Mientras el inicio de sesión está abierto aparte, se mira cada tanto si ya quedó conectado
  useEffect(() => {
    if (!waiting) return;
    const started = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - started > 15 * 60_000) return setWaiting(null);
      const fresh = await qc.fetchQuery({ queryKey: ["tools-catalog"], queryFn: getToolsCatalog, staleTime: 0 }).catch(() => null);
      if (fresh?.oauth[waiting]?.connected) setWaiting(null);
    }, 2500);
    return () => clearInterval(timer);
  }, [waiting, qc]);

  async function connect(name: string) {
    const c = catalog.find((x) => x.name === name);
    if (!c) return;
    setBusy(true);
    try {
      // Queda en las conexiones del proyecto (si no estaba) y después se inicia sesión
      if (!connections[c.name]) {
        await saveConnections({ ...connections, [c.name]: definition(c) });
        await qc.invalidateQueries({ queryKey: ["tools-catalog"] });
      }
      if (c.login === true) {
        const inStudio = typeof window !== "undefined" && Boolean(window.studio);
        const { authorizeUrl } = await startToolLogin(c.name, inStudio);
        // Aparte: así no se pierde nada de esta pantalla
        window.open(authorizeUrl, "_blank");
        setWaiting(c.name);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-container border border-accent bg-panel">
      <div className="flex items-start gap-3 border-b border-line px-5 py-4">
        <KeyRound size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
        <div className="min-w-0">
          <h2 className="text-[16px] font-semibold text-ink">{tr("El arquitecto necesita acceso para leer lo que pasaste")}</h2>
          <p className="mt-0.5 text-ui text-ink-muted">{tr("Conectalo una vez y queda para todo el proyecto: no te lo vuelve a pedir. En cuanto quede conectado, el arquitecto sigue solo.")}</p>
        </div>
      </div>
      <ul className="flex flex-col divide-y divide-line">
        {access.map((a) => {
          const c = catalog.find((x) => x.name === a.service);
          const title = c?.title ?? (a.service === "web" ? tr("Página web") : a.service);
          const st = status(a.service);
          return (
            <li key={a.service} className="flex flex-col gap-2 px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <IntegrationIcon name={a.service} size={18} />
                <span className="min-w-0 flex-1 text-ui font-medium text-ink">{title}</span>
                {st === "ready" && readyAtStart ? null : st === "ready" ? (
                  <span className="inline-flex items-center gap-1.5 text-meta text-ok">
                    <CheckCircle2 size={14} aria-hidden /> {tr("Conectado")}
                  </span>
                ) : st === "key" ? (
                  <Link href="/integrations" className="text-meta text-accent hover:underline">
                    {tr("Cargá su clave en Configuración → Integraciones")}
                  </Link>
                ) : waiting === a.service ? (
                  <span className="inline-flex items-center gap-1.5 text-meta text-ink-muted">
                    <Loader2 size={14} className="animate-spin" aria-hidden /> {tr("Esperando que inicies sesión…")}
                  </span>
                ) : c ? (
                  <Button size="sm" variant="primary" onClick={() => connect(a.service)} disabled={busy}>
                    <Plug aria-hidden /> {tr("Conectar {title}", { title })}
                  </Button>
                ) : null}
              </div>
              {st === "ready" && readyAtStart ? (
                <p className="pl-7 text-meta text-warn">{tr("Está conectado, pero no pudo abrirlo: fijate que tu cuenta tenga acceso a esa página y tocá Reintentar.")}</p>
              ) : !c ? (
                <p className="pl-7 text-meta text-warn">{tr("No pudo abrirlo: hacelo público (o compartilo con tu cuenta) y tocá Reintentar.")}</p>
              ) : null}
              {a.links.map((l) => (
                <a key={l} href={l} target="_blank" rel="noreferrer" className="truncate pl-7 text-meta text-ink-faint hover:text-accent">
                  {l}
                </a>
              ))}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-5 py-3">
        <span className="mr-auto text-meta text-ink-faint">{tr("Sin acceso, arma el equipo con lo que le contaste (no inventa lo que no pudo leer).")}</span>
        <Button variant="ghost" onClick={() => ((sent.current = true), go.mutate())} disabled={go.isPending}>
          {tr("Seguí sin leerlo")}
        </Button>
        <Button variant="primary" onClick={() => ((sent.current = true), go.mutate())} disabled={go.isPending}>
          {tr("Reintentar")}
        </Button>
      </div>
    </section>
  );
}
