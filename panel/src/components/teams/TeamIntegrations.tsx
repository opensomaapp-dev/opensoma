"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bot, CheckCircle2, CircleAlert, Plug, Plus, Save, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { IntegrationIcon } from "@/components/team/IntegrationIcon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Pager, usePaged } from "@/components/ui/pager";
import { type CatalogTool, type OAuthState, TeamSaveError, getToolsCatalog, saveTeam } from "@/lib/api/team";
import { type McpDraft, draftFromEditor, draftToYaml, newKey } from "@/lib/team-draft";
import type { McpYaml, TeamEditorData } from "@/types/team";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";

type Status = "ready" | "connect" | "key" | "tool";

/** Las claves (`${NOMBRE}`) que nombra una integración. */
function secretsOf(m: McpYaml): string[] {
  const out = new Set<string>();
  for (const v of [...Object.values(m.env ?? {}), ...Object.values(m.headers ?? {}), m.url ?? ""]) for (const x of String(v).matchAll(/\$\{([A-Z0-9_]+)\}/gi)) out.add(x[1]);
  return [...out];
}

/** Si la integración ya se puede usar: conectada (login), con su clave cargada, o lo que le falta. */
function statusOf(name: string, m: McpYaml, data: TeamEditorData, oauth: OAuthState | undefined): Status {
  if (m.auth === "tool") return "tool";
  if (m.auth === "oauth") return oauth?.[name]?.connected ? "ready" : "connect";
  return secretsOf(m).every((s) => data.secrets.find((x) => x.name === s)?.set) ? "ready" : "key";
}

const STATUS: Record<Status, { text: () => string; ok: boolean }> = {
  ready: { text: () => tr("lista"), ok: true },
  connect: { text: () => tr("falta conectar"), ok: false },
  key: { text: () => tr("falta la clave"), ok: false },
  tool: { text: () => tr("se conecta en cada herramienta"), ok: true },
};

/**
 * **Integraciones del equipo** (Notion, Jira, un navegador…), como un bloque más de Equipos: una tarjeta por
 * integración, con si ya está lista y qué agentes la usan. Se abre en una ventana para marcar quién la usa o sacarla,
 * y «Nueva integración» la suma eligiéndola de la lista. Conectarla (iniciar sesión o cargar su clave) se hace en
 * Configuración → Integraciones: las claves nunca se escriben acá.
 */
export function TeamIntegrations({ data, working, onChange }: { data: TeamEditorData; working: boolean; onChange: () => void }) {
  const catalog = useQuery({ queryKey: ["tools-catalog"], queryFn: getToolsCatalog, staleTime: 60_000 });
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const mcp = data.team?.mcp ?? {};
  const names = Object.keys(mcp);
  const roles = Object.entries(data.team?.roles ?? {});
  const users = (name: string) => roles.filter(([, r]) => (r.mcp ?? []).includes(name)).map(([id]) => id);
  const titleOf = (name: string) => catalog.data?.catalog.find((c) => c.name === name)?.title ?? name;
  const { rows, pager } = usePaged(names, 12);
  return (
    <section className="overflow-hidden rounded-container border border-line bg-panel">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <Plug size={17} className="shrink-0 text-accent" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            {tr("Integraciones")} <span className="rounded-full bg-surface-sunk px-1.5 text-[11px] font-normal tabular-nums text-ink-muted">{names.length}</span>
          </h2>
          <p className="text-meta text-ink-faint">{tr("Los servicios de afuera que usa el equipo (Notion, Jira, un navegador…) y qué agentes los usan.")}</p>
        </div>
        <Button size="sm" variant="secondary" disabled={working} title={working ? tr("Hay sesiones trabajando: esperá a que terminen") : undefined} onClick={() => setAdding(true)}>
          <Plus aria-hidden /> {tr("Nueva integración")}
        </Button>
      </div>
      {!names.length ? (
        <p className="px-4 py-6 text-ui text-ink-muted">{tr("El equipo no usa ninguna integración. Sumá una si tus agentes tienen que leer o escribir en otro servicio.")}</p>
      ) : (
        <>
          <ul className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((name) => {
              const st = STATUS[statusOf(name, mcp[name], data, catalog.data?.oauth)];
              const who = users(name);
              return (
                <li key={name}>
                  <button
                    type="button"
                    onClick={() => setOpen(name)}
                    className="flex h-full w-full flex-col gap-1.5 rounded border border-line bg-surface p-3 text-left transition-colors hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <span className="flex items-center gap-2">
                      <IntegrationIcon name={name} size={24} />
                      <span className="min-w-0 flex-1 truncate text-ui font-medium text-ink">{titleOf(name)}</span>
                      <span className={cn("inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[11px]", st.ok ? "border-line text-ok" : "border-warn bg-warn-tint text-warn")}>
                        {st.ok ? <CheckCircle2 size={11} aria-hidden /> : <CircleAlert size={11} aria-hidden />} {st.text()}
                      </span>
                    </span>
                    <span className="mt-auto pt-1">
                      {who.length ? (
                        <span className="inline-flex flex-wrap items-center gap-1 text-[11px] text-ink-muted" title={who.join(", ")}>
                          <Bot size={11} aria-hidden />
                          {who.slice(0, 3).join(", ")}
                          {who.length > 3 ? ` +${who.length - 3}` : ""}
                        </span>
                      ) : (
                        <span className="rounded border border-warn bg-warn-tint px-1.5 py-0.5 text-[11px] text-warn">{tr("sin usar")}</span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <Pager {...pager} label={tr("Integraciones")} className="border-t border-line px-4 py-2" />
        </>
      )}

      <Dialog open={Boolean(open)} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="w-[min(620px,calc(100vw-2rem))] max-w-none gap-0 p-0 sm:max-w-none">
          {open && mcp[open] ? (
            <UseForm key={open} data={data} name={open} title={titleOf(open)} status={statusOf(open, mcp[open], data, catalog.data?.oauth)} onClose={() => setOpen(null)} onSaved={onChange} />
          ) : null}
        </DialogContent>
      </Dialog>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-h-[90vh] w-[min(760px,calc(100vw-2rem))] max-w-none gap-0 overflow-hidden p-0 sm:max-w-none">
          {adding ? <AddForm data={data} catalog={(catalog.data?.catalog ?? []).filter((c) => !names.includes(c.name))} loading={catalog.isLoading} onClose={() => setAdding(false)} onSaved={onChange} /> : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** Los agentes del equipo, para marcar quién usa la integración. */
function Agents({ data, users, setUsers }: { data: TeamEditorData; users: Set<string>; setUsers: (s: Set<string>) => void }) {
  const ids = [...data.order, ...Object.keys(data.team?.roles ?? {}).filter((id) => !data.order.includes(id))];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h3 className="mr-auto text-ui font-semibold text-ink">{tr("Quién la usa")}</h3>
        <Button size="sm" variant="ghost" onClick={() => setUsers(new Set(ids))}>
          {tr("Todos")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setUsers(new Set())}>
          {tr("Ninguno")}
        </Button>
      </div>
      <ul className="grid gap-1 sm:grid-cols-2">
        {ids.map((id) => (
          <li key={id}>
            <label className="flex cursor-pointer items-center gap-2 rounded border border-transparent px-2 py-1.5 text-ui text-ink hover:border-line hover:bg-surface">
              <input
                type="checkbox"
                checked={users.has(id)}
                onChange={(e) => {
                  const next = new Set(users);
                  if (e.target.checked) next.add(id);
                  else next.delete(id);
                  setUsers(next);
                }}
              />
              {id}
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

const failText = (err: unknown) => (err instanceof TeamSaveError && err.problems.length ? err.problems.join(" · ") : err instanceof Error ? err.message : String(err));

/** Una integración del equipo: si está lista, quién la usa, y sacarla. */
function UseForm({ data, name, title, status, onClose, onSaved }: { data: TeamEditorData; name: string; title: string; status: Status; onClose: () => void; onSaved: () => void }) {
  const start = Object.entries(data.team?.roles ?? {})
    .filter(([, r]) => (r.mcp ?? []).includes(name))
    .map(([id]) => id);
  const [users, setUsers] = useState<Set<string>>(() => new Set(start));
  const [saving, setSaving] = useState(false);
  const changed = users.size !== start.length || start.some((id) => !users.has(id));
  const st = STATUS[status];

  const apply = async (remove: boolean) => {
    const draft = draftFromEditor(data, data.projectName);
    if (!draft) return;
    if (remove && !window.confirm(tr("¿Sacar {title} del equipo? Ningún agente la va a poder usar. La conexión y su clave quedan guardadas por si la volvés a sumar.", { title }))) return;
    setSaving(true);
    try {
      await saveTeam(
        draftToYaml({
          ...draft,
          mcp: remove ? draft.mcp.filter((m) => m.name !== name) : draft.mcp,
          roles: draft.roles.map((r) => {
            const rest = r.mcp.filter((x) => x !== name);
            return { ...r, mcp: !remove && users.has(r.id) ? [...rest, name] : rest };
          }),
        }),
      );
      toast.success(remove ? tr("{title} ya no está en el equipo", { title }) : tr("{title} guardada", { title }));
      onSaved();
      onClose();
    } catch (err) {
      toast.error(failText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col">
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="flex items-center gap-2 text-[17px] text-ink">
          <IntegrationIcon name={name} size={22} /> {title}
        </DialogTitle>
        <DialogDescription className="text-ui text-ink-muted">{tr("Elegí qué agentes del equipo pueden usar esta integración.")}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4 px-5 py-4">
        <div className={cn("flex flex-wrap items-center gap-2 rounded border px-3 py-2 text-ui", st.ok ? "border-line text-ink-muted" : "border-warn bg-warn-tint text-warn")}>
          {st.ok ? <CheckCircle2 size={15} className="text-ok" aria-hidden /> : <CircleAlert size={15} aria-hidden />}
          <span className="min-w-0 flex-1">
            {status === "ready"
              ? tr("Está lista para usar.")
              : status === "tool"
                ? tr("Cada herramienta de IA inicia sesión por su cuenta en este servicio.")
                : status === "connect"
                  ? tr("Todavía no está conectada: hay que iniciar sesión en el servicio.")
                  : tr("Le falta su clave: se carga una vez y queda guardada cifrada.")}
          </span>
          <Link href="/integrations" className="inline-flex h-7 items-center gap-1 rounded border border-line-strong bg-surface px-2 text-meta font-medium text-ink hover:bg-surface-hover">
            <Plug size={13} aria-hidden /> {status === "ready" ? tr("Ver la conexión") : tr("Conectar")}
          </Link>
        </div>
        <Agents data={data} users={users} setUsers={setUsers} />
        {!users.size ? <p className="rounded border border-warn bg-warn-tint px-2 py-1.5 text-meta text-warn">{tr("Nadie la usa todavía: marcá al menos un agente para que sirva.")}</p> : null}
      </div>
      <DialogFooter className="m-0 flex items-center gap-2 border-t border-line px-5 py-3">
        <Button variant="ghost" className="mr-auto text-danger hover:text-danger" onClick={() => apply(true)} disabled={saving}>
          <Trash2 aria-hidden /> {tr("Sacar del equipo")}
        </Button>
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {tr("Cancelar")}
        </Button>
        <Button variant="primary" onClick={() => apply(false)} disabled={saving || !changed}>
          <Save aria-hidden /> {saving ? tr("Guardando…") : tr("Guardar")}
        </Button>
      </DialogFooter>
    </div>
  );
}

/** Sumar una integración: se elige de la lista y se marca quién la usa; después se conecta. */
function AddForm({ data, catalog, loading, onClose, onSaved }: { data: TeamEditorData; catalog: CatalogTool[]; loading: boolean; onClose: () => void; onSaved: () => void }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<CatalogTool | null>(null);
  const [users, setUsers] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const text = q.trim().toLowerCase();
  const offered = catalog.filter((c) => !c.hidden);
  const shown = text ? offered.filter((c) => `${c.name} ${c.title} ${c.description}`.toLowerCase().includes(text)) : offered;
  const needsConnect = picked ? Boolean(picked.login) || picked.secrets.length > 0 || Boolean(picked.flows) : false;

  const add = async () => {
    const draft = draftFromEditor(data, data.projectName);
    if (!draft || !picked) return;
    const c = picked;
    const m: McpDraft = {
      key: newKey(),
      name: c.name,
      kind: c.server.auth === "tool" ? "tool" : c.server.auth === "oauth" ? "oauth" : c.server.url ? "url" : "command",
      command: c.server.command ?? "",
      args: (c.server.args ?? []).join(" "),
      url: c.server.url ?? "",
      env: Object.entries(c.server.env ?? c.server.headers ?? {}).map(([k, v]) => ({ k, v })),
    };
    setSaving(true);
    try {
      await saveTeam(draftToYaml({ ...draft, mcp: [...draft.mcp, m], roles: draft.roles.map((r) => (users.has(r.id) && !r.mcp.includes(c.name) ? { ...r, mcp: [...r.mcp, c.name] } : r)) }));
      toast.success(tr("{title} se sumó al equipo", { title: c.title }), needsConnect ? { description: tr("Falta conectarla: tocá su tarjeta y después Conectar.") } : undefined);
      onSaved();
      onClose();
    } catch (err) {
      toast.error(failText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex max-h-[90vh] flex-col">
      <DialogHeader className="border-b border-line px-5 py-4">
        <DialogTitle className="flex items-center gap-2 text-[17px] text-ink">
          <Plug size={18} className="text-accent" aria-hidden /> {tr("Nueva integración")}
        </DialogTitle>
        <DialogDescription className="text-ui text-ink-muted">{picked ? tr("Marcá qué agentes la van a usar.") : tr("Elegí el servicio que tiene que usar el equipo.")}</DialogDescription>
      </DialogHeader>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-5 py-4">
        {!picked ? (
          <>
            <label className="relative block">
              <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden />
              <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Buscar: Notion, Jira, GitHub…")} aria-label={tr("Buscar integraciones")} className="pl-8" />
            </label>
            {loading ? (
              <p className="text-ui text-ink-muted">{tr("Cargando integraciones…")}</p>
            ) : !shown.length ? (
              <p className="text-ui text-ink-muted">{catalog.length ? tr("Ninguna coincide con la búsqueda.") : tr("El equipo ya tiene todas las integraciones de la lista.")}</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {shown.map((c) => (
                  <li key={c.name}>
                    <button
                      type="button"
                      onClick={() => {
                        setPicked(c);
                        // (de arranque, los agentes que suelen necesitarla: nadie; los marca la persona)
                        setUsers(new Set());
                      }}
                      className="flex h-full w-full items-start gap-2.5 rounded border border-line bg-surface p-3 text-left transition-colors hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <IntegrationIcon name={c.name} size={26} />
                      <span className="min-w-0">
                        <span className="block text-ui font-medium text-ink">{c.title}</span>
                        <span className="line-clamp-2 block text-meta text-ink-muted">{c.description}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-meta text-ink-faint">
              {tr("¿No está en la lista? En Configuración → Integraciones podés sumar cualquier otra a mano.")}{" "}
              <Link href="/integrations" className="text-accent hover:underline">
                {tr("Ir a Integraciones")}
              </Link>
            </p>
          </>
        ) : (
          <>
            <div className="flex items-start gap-3 rounded border border-line bg-surface p-3">
              <IntegrationIcon name={picked.name} size={30} />
              <div className="min-w-0 flex-1">
                <p className="text-ui font-semibold text-ink">{picked.title}</p>
                <p className="text-meta text-ink-muted">{picked.description}</p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setPicked(null)}>
                {tr("Cambiar")}
              </Button>
            </div>
            <Agents data={data} users={users} setUsers={setUsers} />
            {needsConnect ? <p className="text-meta text-ink-faint">{tr("Después de sumarla hay que conectarla (iniciar sesión o cargar su clave): se hace una vez, desde su tarjeta.")}</p> : null}
          </>
        )}
      </div>
      <DialogFooter className="m-0 flex items-center gap-2 border-t border-line px-5 py-3">
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          {tr("Cancelar")}
        </Button>
        {picked ? (
          <Button variant="primary" onClick={add} disabled={saving}>
            <Plus aria-hidden /> {saving ? tr("Sumando…") : tr("Sumar al equipo")}
          </Button>
        ) : null}
      </DialogFooter>
    </div>
  );
}
