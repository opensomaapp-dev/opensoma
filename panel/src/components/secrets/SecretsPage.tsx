"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, Loader2, Lock, Plus, ShieldCheck, Trash2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Loading } from "@/components/feedback/Loading";
import { tr } from "@/i18n/text";

type Item = { name: string; source: "opensoma" | "proyecto" | "entorno"; last4: string | null; updatedAt: string | null };
type Needed = { name: string; tools: string[]; roles: string[] };
type Data = { items: Item[]; needed: Needed[]; encrypted: boolean; protection?: string; platform?: string };

async function getSecrets(): Promise<Data> {
  const res = await fetch("/api/secrets", { cache: "no-store" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message ?? tr("No se pudieron leer las claves"));
  return data;
}

async function act(body: { action: "set" | "delete" | "migrate"; name: string; value?: string }) {
  const res = await fetch("/api/secrets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message ?? tr("No se pudo guardar"));
  return data;
}

/**
 * Claves y tokens: se cargan acá (nunca editando archivos). Se guardan cifradas con el usuario del sistema,
 * fuera del proyecto, y nunca se vuelven a mostrar completas.
 */
export function SecretsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["secrets"], queryFn: getSecrets });
  const run = useMutation({
    mutationFn: act,
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: ["secrets"] });
      qc.invalidateQueries({ queryKey: ["team"] });
      toast.success(v.action === "delete" ? tr("Borrada {name}", { name: v.name }) : tr("Guardada {name}", { name: v.name }));
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : String(err)),
  });

  if (q.isError) return <p className="p-6 text-ui text-danger">{String(q.error)}</p>;
  if (!q.data) return <Loading className="p-6" label={tr("Cargando claves…")} />;
  const { items, needed, encrypted, protection, platform } = q.data;
  const byName = new Map(items.map((i) => [i.name, i]));
  const others = items.filter((i) => !needed.some((n) => n.name === i.name));

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-6 p-6">
        <header>
          <h1 className="text-[24px] font-semibold text-ink">{tr("Claves")}</h1>
          <p className="mt-1 text-ui text-ink-muted">
            {tr("Tokens y claves que usan las herramientas del equipo (por ejemplo, el token de Notion o una clave de API). Se cargan acá: no hace falta tocar ningún archivo.")}
          </p>
          <p className="mt-2 flex items-start gap-2 rounded border border-line bg-surface-sunk px-3 py-2 text-meta text-ink-muted">
            <ShieldCheck size={14} className="mt-0.5 shrink-0 text-ok" aria-hidden />
            {!encrypted
              ? tr("Se guardan en tu carpeta de usuario con permisos solo para vos (no en el proyecto: no viajan con él ni van a git). Después de guardarlas solo se ven los últimos 4 caracteres.")
              : protection === "keychain"
                ? tr("Se guardan cifradas con el Llavero de macOS, en tu carpeta de usuario (no en el proyecto: no viajan con él ni van a git). Después de guardarlas solo se ven los últimos 4 caracteres.")
                : protection === "secret-service"
                  ? tr("Se guardan cifradas con el llavero de tu sesión de Linux, en tu carpeta de usuario (no en el proyecto: no viajan con él ni van a git). Después de guardarlas solo se ven los últimos 4 caracteres.")
                  : tr("Se guardan cifradas con tu usuario de Windows, en tu carpeta de usuario (no en el proyecto: no viajan con él ni van a git). Después de guardarlas solo se ven los últimos 4 caracteres.")}
            {!encrypted && platform === "linux" && (
              <span className="mt-1 block text-warn">
                {tr("Ahora no están cifradas: opensoma no encontró el llavero de tu sesión. Instalá el paquete libsecret-tools (trae secret-tool), abrí tu sesión de escritorio y volvé a abrir opensoma: se cifran solas.")}
              </span>
            )}
          </p>
        </header>

        <section aria-label={tr("Las que pide el equipo")} className="rounded-container border border-line bg-panel p-4">
          <h2 className="text-[15px] font-semibold text-ink">{tr("Las que pide tu equipo")}</h2>
          {needed.length === 0 ? (
            <p className="mt-1 text-meta text-ink-muted">{tr("El equipo de este proyecto no usa herramientas que necesiten claves.")}</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2">
              {needed.map((n) => (
                <SecretRow
                  key={n.name}
                  name={n.name}
                  item={byName.get(n.name) ?? null}
                  usage={tr("La usa {v1}{v2}", { v1: n.tools.join(", "), v2: n.roles.length ? ` (roles: ${n.roles.join(", ")})` : "" })}
                  busy={run.isPending}
                  onAct={(a) => run.mutate(a)}
                />
              ))}
            </ul>
          )}
        </section>

        <section aria-label={tr("Otras claves")} className="rounded-container border border-line bg-panel p-4">
          <h2 className="text-[15px] font-semibold text-ink">{tr("Otras claves guardadas")}</h2>
          {others.length === 0 ? <p className="mt-1 text-meta text-ink-muted">{tr("Ninguna.")}</p> : null}
          <ul className="mt-3 flex flex-col gap-2">
            {others.map((i) => (
              <SecretRow key={i.name} name={i.name} item={i} busy={run.isPending} onAct={(a) => run.mutate(a)} />
            ))}
          </ul>
          <NewSecret busy={run.isPending} onSave={(name, value) => run.mutate({ action: "set", name, value })} />
        </section>
      </div>
    </div>
  );
}

function SecretRow({
  name,
  item,
  usage,
  busy,
  onAct,
}: {
  name: string;
  item: Item | null;
  usage?: string;
  busy: boolean;
  onAct: (a: { action: "set" | "delete" | "migrate"; name: string; value?: string }) => void;
}) {
  const [changing, setEditing] = useState(false);
  // Si falta (o se acaba de borrar), el campo para cargarla está siempre a la vista
  const editing = changing || !item;
  const [value, setValue] = useState("");
  const legacy = item?.source === "proyecto";
  return (
    <li className="rounded border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <KeyRound size={14} className="text-ink-faint" aria-hidden />
        <code className="font-mono text-ui text-ink">{name}</code>
        {item ? (
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 text-meta", legacy ? "border-warn text-warn" : "border-ok text-ok")}>
            {legacy ? <TriangleAlert size={12} aria-hidden /> : <CheckCircle2 size={12} aria-hidden />}
            {legacy ? tr("en el archivo viejo del proyecto") : tr("cargada")}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-danger px-2 text-meta text-danger">
            <TriangleAlert size={12} aria-hidden /> {tr("falta")}
          </span>
        )}
        {item?.last4 ? <span className="font-mono text-meta text-ink-faint">•••• {item.last4}</span> : null}
        <div className="ml-auto flex gap-2">
          {legacy ? (
            <Button size="sm" disabled={busy} onClick={() => onAct({ action: "migrate", name })} title={tr("La guarda cifrada y la saca del archivo")}>
              <Lock aria-hidden /> {tr("Guardar cifrada")}
            </Button>
          ) : null}
          {item && !editing ? (
            <Button size="sm" variant="secondary" onClick={() => setEditing(true)}>
              {tr("Cambiar")}
            </Button>
          ) : null}
          {item?.source === "opensoma" ? (
            <Button size="icon-sm" variant="ghost" disabled={busy} onClick={() => onAct({ action: "delete", name })} aria-label={tr("Borrar {name}", { name })} title={tr("Borrar")}>
              <Trash2 aria-hidden />
            </Button>
          ) : null}
        </div>
      </div>
      {usage ? <p className="mt-1 text-meta text-ink-muted">{usage}</p> : null}
      {editing ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!value.trim()) return;
            onAct({ action: "set", name, value });
            setValue("");
            setEditing(false);
          }}
        >
          <Input
            type="password"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={tr("Pegá el valor")}
            aria-label={tr("Valor de {name}", { name })}
            className="flex-1"
          />
          <Button type="submit" size="sm" disabled={busy || !value.trim()}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null} {tr("Guardar")}
          </Button>
          {item ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => (setEditing(false), setValue(""))}>
              {tr("Cancelar")}
            </Button>
          ) : null}
        </form>
      ) : null}
    </li>
  );
}

function NewSecret({ busy, onSave }: { busy: boolean; onSave: (name: string, value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  if (!open) {
    return (
      <Button size="sm" variant="secondary" className="mt-3" onClick={() => setOpen(true)}>
        <Plus aria-hidden /> {tr("Agregar una clave")}
      </Button>
    );
  }
  return (
    <form
      className="mt-3 flex flex-col gap-2 rounded border border-line p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(name.trim(), value);
        setName("");
        setValue("");
        setOpen(false);
      }}
    >
      <Input value={name} onChange={(e) => setName(e.target.value.toUpperCase())} placeholder={tr("NOMBRE (ej. OPENROUTER_API_KEY)")} aria-label={tr("Nombre de la clave")} />
      <Input type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} placeholder={tr("Pegá el valor")} aria-label={tr("Valor de la clave")} />
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          {tr("Cancelar")}
        </Button>
        <Button type="submit" size="sm" disabled={busy || !name.trim() || !value.trim()}>
          {tr("Guardar")}
        </Button>
      </div>
    </form>
  );
}
