"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, ClipboardPaste, Loader2, Play, Plus, Save, Trash2, Wand2, Workflow, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { type Field, type FieldType, type Flow, type FlowTestResult, getFlows, saveFlows, testFlow } from "@/lib/api/flows";
import { FIELD_TYPES, TYPE_LABELS, exampleFromFields, fieldsFromExample, secretVarFor, toolNameFor } from "@opensoma/flows/schema.mjs";
import { SecretRow } from "./TeamEditor";
import { Loading } from "@/components/feedback/Loading";
import { tr } from "@/i18n/text";

const SELECT = "h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink";
const METHODS = ["POST", "GET", "PUT", "PATCH", "DELETE"] as const;
const AUTH = [
  { id: "ninguna", label: tr("Sin clave") },
  { id: "header", label: tr("API key en un encabezado") },
  { id: "bearer", label: tr("Token (Bearer)") },
  { id: "basic", label: tr("Usuario y contraseña") },
] as const;

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^[^a-z]+/, "")
    .slice(0, 40);

const newFlow = (): Flow => ({
  id: "",
  nombre: "",
  descripcion: "",
  url: "",
  metodo: "POST",
  auth: { tipo: "ninguna" },
  entrada: [],
  salida: [],
  esperaSeg: 120,
});

/**
 * Flujos de n8n (o cualquier webhook) del proyecto: cada uno es una acción para los agentes. Se arma visualmente
 * lo que se le manda y lo que devuelve (sin escribir JSON), se carga su clave y se prueba antes de usarlo.
 */
export function FlowsEditor() {
  const q = useQuery({ queryKey: ["flujos"], queryFn: getFlows });
  const [flows, setFlows] = useState<Flow[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const list = flows ?? q.data?.flujos ?? [];
  const claves = q.data?.claves ?? [];

  const update = (i: number, fn: (f: Flow) => Flow) => {
    setFlows(list.map((f, j) => (j === i ? fn(f) : f)));
    setDirty(true);
  };

  async function save() {
    setSaving(true);
    try {
      const r = await saveFlows(list);
      setFlows(r.flujos);
      setDirty(false);
      toast.success(tr("Flujos guardados: los agentes ya pueden usarlos"));
      await q.refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  if (q.isLoading) return <Loading className="" label={tr("Cargando flujos…")} />;
  if (q.isError) return <p className="text-ui text-danger">{String(q.error)}</p>;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Workflow size={16} className="text-accent" aria-hidden />
        <h4 className="flex-1 text-ui font-semibold text-ink">{tr("Flujos (")}{list.length})</h4>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setFlows([...list, newFlow()]);
            setOpen(list.length);
            setDirty(true);
          }}
        >
          <Plus aria-hidden /> {tr("Agregar flujo")}
        </Button>
        <Button size="sm" onClick={save} disabled={!dirty || saving}>
          {saving ? <Loader2 className="animate-spin" aria-hidden /> : <Save aria-hidden />} {tr("Guardar flujos")}
        </Button>
      </div>
      {dirty ? <p className="text-meta text-warn">{tr("Hay cambios en los flujos sin guardar.")}</p> : null}
      {!list.length ? (
        <p className="rounded border border-dashed border-line-strong p-4 text-ui text-ink-muted">
          {tr("Todavía no hay flujos. Tocá")} <strong>{tr("Agregar flujo")}</strong> {tr("y pegá la dirección del nodo")} <em>{tr("Webhook")}</em> {tr("de tu flujo de n8n.")}
        </p>
      ) : null}
      {list.map((f, i) => (
        <FlowCard
          key={i}
          flow={f}
          open={open === i}
          onToggle={() => setOpen(open === i ? null : i)}
          hasKey={Boolean(f.id) && claves.includes(secretVarFor(f.id))}
          onKeySaved={() => void q.refetch()}
          update={(fn) => update(i, fn)}
          remove={() => {
            setFlows(list.filter((_, j) => j !== i));
            setOpen(null);
            setDirty(true);
          }}
        />
      ))}
    </div>
  );
}

function FlowCard({
  flow,
  open,
  onToggle,
  hasKey,
  onKeySaved,
  update,
  remove,
}: {
  flow: Flow;
  open: boolean;
  onToggle: () => void;
  hasKey: boolean;
  onKeySaved: () => void;
  update: (fn: (f: Flow) => Flow) => void;
  remove: () => void;
}) {
  const set = (patch: Partial<Flow>) => update((f) => ({ ...f, ...patch }));
  const [idTouched, setIdTouched] = useState(Boolean(flow.id));
  const testUrl = /\/webhook-test\//.test(flow.url);
  const needsKey = flow.auth.tipo !== "ninguna";

  return (
    <article className="rounded border border-line">
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-surface-hover">
        {open ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
        <span className="rounded bg-neutral-tint px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">{flow.metodo}</span>
        <span className="min-w-0 flex-1 truncate text-ui font-medium text-ink">{flow.nombre || tr("Flujo nuevo")}</span>
        {flow.id ? <span className="hidden font-mono text-meta text-ink-faint sm:inline">{toolNameFor(flow.id)}</span> : null}
        {needsKey && !hasKey ? <span className="text-meta text-warn">{tr("falta la clave")}</span> : null}
        <span className="text-meta text-ink-faint">
          {tr("{n, plural, one {# campo} other {# campos}}", { n: flow.entrada.length })} → {flow.salida.length}
        </span>
      </button>
      {open ? (
        <div className="flex flex-col gap-5 border-t border-line p-4">
          {/* Qué es */}
          <div className="grid gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1 text-ui text-ink">
              {tr("Nombre")}
              <Input
                value={flow.nombre}
                placeholder={tr("Ej.: Alta de cliente")}
                onChange={(e) => set({ nombre: e.target.value, ...(idTouched ? {} : { id: slug(e.target.value) }) })}
              />
            </label>
            <label className="flex flex-col gap-1 text-ui text-ink">
              {tr("Identificador")}
              <Input
                value={flow.id}
                className="font-mono"
                placeholder="alta-cliente"
                onChange={(e) => {
                  setIdTouched(true);
                  set({ id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") });
                }}
              />
              <span className="text-meta text-ink-faint">{tr("El agente lo ve como")} {flow.id ? <code className="font-mono">{toolNameFor(flow.id)}</code> : "flujo_…"}</span>
            </label>
            <label className="flex flex-col gap-1 text-ui text-ink md:col-span-2">
              {tr("Para qué sirve (lo lee el agente para saber cuándo usarlo)")}
              <Textarea
                rows={2}
                value={flow.descripcion}
                placeholder={tr("Ej.: Crea el cliente en el CRM y devuelve su número. Usalo cuando haya que dar de alta un cliente nuevo.")}
                onChange={(e) => set({ descripcion: e.target.value })}
              />
            </label>
          </div>

          {/* Dónde está */}
          <section className="flex flex-col gap-2">
            <h5 className="text-ui font-semibold text-ink">{tr("Conexión")}</h5>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select className={cn(SELECT, "sm:w-28")} value={flow.metodo} onChange={(e) => set({ metodo: e.target.value as Flow["metodo"] })} aria-label={tr("Método")}>
                {METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              <Input
                value={flow.url}
                className="flex-1 font-mono"
                placeholder="https://tu-n8n.com/webhook/alta-cliente"
                onChange={(e) => set({ url: e.target.value.trim() })}
                aria-label={tr("Dirección del webhook")}
              />
            </div>
            <p className="text-meta text-ink-faint">
              {tr("En n8n: abrí el nodo")} <strong>{tr("Webhook")}</strong> {tr("del flujo →")} <strong>{tr("Production URL")}</strong>{tr(". Para que devuelva datos, el flujo tiene que terminar en")} <strong>{tr("Respond to Webhook")}</strong> {tr("(o el Webhook con «Respond: When last node finishes»).")}
            </p>
            {testUrl ? (
              <p className="flex items-start gap-1.5 rounded border border-warn bg-warn-tint px-2 py-1.5 text-meta text-ink">
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warn" aria-hidden />
                {tr("Es la dirección de")} <strong>{tr("prueba")}</strong> {tr("(/webhook-test/): solo funciona mientras el flujo está abierto en n8n escuchando. Para los agentes usá la de producción (/webhook/) con el flujo activo.")}
              </p>
            ) : null}
            <label className="flex items-center gap-2 text-ui text-ink">
              {tr("Esperar la respuesta hasta")}
              <Input
                type="number"
                min={5}
                max={600}
                value={flow.esperaSeg ?? 120}
                onChange={(e) => set({ esperaSeg: Number(e.target.value) || 120 })}
                className="w-24"
              />
              {tr("segundos")}
            </label>
          </section>

          {/* Clave */}
          <section className="flex flex-col gap-2">
            <h5 className="text-ui font-semibold text-ink">{tr("Seguridad")}</h5>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                className={cn(SELECT, "sm:w-64")}
                value={flow.auth.tipo}
                onChange={(e) => {
                  const tipo = e.target.value as Flow["auth"]["tipo"];
                  set({ auth: { tipo, ...(tipo === "header" ? { header: flow.auth.header ?? "X-API-Key" } : {}), ...(tipo === "basic" ? { usuario: flow.auth.usuario ?? "" } : {}) } });
                }}
                aria-label={tr("Tipo de clave")}
              >
                {AUTH.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>
              {flow.auth.tipo === "header" ? (
                <Input
                  value={flow.auth.header ?? ""}
                  className="font-mono sm:w-56"
                  placeholder="X-API-Key"
                  onChange={(e) => set({ auth: { ...flow.auth, header: e.target.value.trim() } })}
                  aria-label={tr("Nombre del encabezado")}
                />
              ) : null}
              {flow.auth.tipo === "basic" ? (
                <Input value={flow.auth.usuario ?? ""} className="sm:w-56" placeholder={tr("usuario")} onChange={(e) => set({ auth: { ...flow.auth, usuario: e.target.value } })} aria-label={tr("Usuario")} />
              ) : null}
            </div>
            {needsKey ? (
              flow.id ? (
                <>
                  <SecretRow
                    name={secretVarFor(flow.id)}
                    label={flow.auth.tipo === "basic" ? tr("Contraseña") : flow.auth.tipo === "bearer" ? tr("Token") : tr("Valor de la API key")}
                    set={hasKey}
                    onSaved={async () => onKeySaved()}
                  />
                  <p className="text-meta text-ink-faint">
                    {tr("Se guarda cifrada en tu usuario de Windows: no va a git, ni al archivo de flujos, ni a la configuración de los agentes. En n8n es la credencial")} <strong>{tr("Header Auth")}</strong> {tr("o")} <strong>{tr("Basic Auth")}</strong> {tr("del nodo Webhook.")}
                  </p>
                </>
              ) : (
                <p className="text-meta text-warn">{tr("Poné el nombre del flujo para poder cargar la clave.")}</p>
              )
            ) : null}
          </section>

          {/* Envío */}
          <FieldsSection
            title={tr("Lo que se le manda")}
            hint={tr("Los datos que el agente completa al usar el flujo. El agente ve el nombre, el tipo y la descripción de cada campo.")}
            fields={flow.entrada}
            onChange={(entrada) => set({ entrada })}
            pasteLabel={tr("Tengo un ejemplo")}
          />

          {/* Respuesta y prueba */}
          <ResponseSection flow={flow} onChange={(salida) => set({ salida })} canTest={Boolean(flow.url) && (!needsKey || hasKey)} needsKey={needsKey && !hasKey} />

          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={remove}>
              <Trash2 aria-hidden /> {tr("Quitar este flujo")}
            </Button>
          </div>
        </div>
      ) : null}
    </article>
  );
}

/** Campos (envío o respuesta) con su vista previa en JSON y el atajo de pegar un ejemplo. */
function FieldsSection({
  title,
  hint,
  fields,
  onChange,
  pasteLabel,
  extra,
}: {
  title: string;
  hint: string;
  fields: Field[];
  onChange: (f: Field[]) => void;
  pasteLabel: string;
  extra?: React.ReactNode;
}) {
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState("");
  const preview = useMemo(() => JSON.stringify(exampleFromFields(fields), null, 2), [fields]);

  function applyPasted() {
    try {
      const fromExample = fieldsFromExample(JSON.parse(pasted)) as Field[];
      onChange(fromExample);
      setPasting(false);
      setPasted("");
      toast.success(tr("{length} campo(s) armados desde el ejemplo. Completá la descripción de cada uno.", { length: fromExample.length }));
    } catch {
      toast.error("Eso no es un JSON válido. Copialo entero, desde la primera { hasta la última }.");
    }
  }

  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <h5 className="flex-1 text-ui font-semibold text-ink">{title}</h5>
        {extra}
        <Button variant="ghost" size="sm" onClick={() => setPasting((p) => !p)}>
          <ClipboardPaste aria-hidden /> {pasteLabel}
        </Button>
      </div>
      <p className="text-meta text-ink-faint">{hint}</p>
      {pasting ? (
        <div className="flex flex-col gap-2 rounded border border-line p-3">
          <p className="text-meta text-ink-muted">{tr("Pegá un JSON de ejemplo (por ejemplo el que te pasó quien armó el flujo) y se arman los campos solos.")}</p>
          <Textarea rows={6} className="font-mono text-[12px]" value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder='{ "nombre": "Ana Pérez", "email": "ana@ejemplo.com" }' />
          <Button size="sm" className="self-start" onClick={applyPasted} disabled={!pasted.trim()}>
            <Wand2 aria-hidden /> {tr("Armar los campos")}
          </Button>
        </div>
      ) : null}
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_280px]">
        <FieldsEditor fields={fields} onChange={onChange} />
        <div className="flex flex-col gap-1">
          <span className="text-meta text-ink-faint">{tr("Así queda el JSON (con valores de ejemplo)")}</span>
          <pre className="max-h-80 overflow-auto rounded border border-line bg-canvas p-2 font-mono text-[12px] leading-5 text-ink-muted">{preview}</pre>
        </div>
      </div>
    </section>
  );
}

/** Lo que devuelve el flujo + probarlo con datos de ejemplo y usar la respuesta como modelo. */
function ResponseSection({ flow, onChange, canTest, needsKey }: { flow: Flow; onChange: (f: Field[]) => void; canTest: boolean; needsKey: boolean }) {
  const [datos, setDatos] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<FlowTestResult | null>(null);
  const sample = datos ?? JSON.stringify(exampleFromFields(flow.entrada), null, 2);

  async function run() {
    let parsed: unknown;
    try {
      parsed = JSON.parse(sample);
    } catch {
      toast.error(tr("Los datos de prueba no son un JSON válido."));
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      setResult(await testFlow(flow, parsed));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const pretty = result ? (result.data !== null ? JSON.stringify(result.data, null, 2) : result.text) : "";

  return (
    <>
      <FieldsSection
        title={tr("Lo que devuelve")}
        hint={tr("Qué contesta el flujo. Con la descripción de cada campo el agente entiende la respuesta. Lo más fácil: probalo y usá la respuesta como modelo.")}
        fields={flow.salida}
        onChange={onChange}
        pasteLabel={tr("Tengo un ejemplo")}
      />
      <section className="flex flex-col gap-2 rounded border border-line p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h5 className="flex-1 text-ui font-semibold text-ink">{tr("Probar el flujo")}</h5>
          <Button size="sm" onClick={run} disabled={!canTest || busy} title={!canTest ? (needsKey ? tr("Cargá la clave primero") : tr("Falta la dirección")) : undefined}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Play aria-hidden />} {busy ? tr("Llamando…") : tr("Probar con estos datos")}
          </Button>
        </div>
        <p className="text-meta text-ink-faint">
          {tr("Ojo: el flujo se ejecuta de verdad (si manda un mail o carga un dato, lo hace). Usá datos de prueba.")}
          {needsKey ? " " + tr("Cargá la clave antes de probar.") : ""}
        </p>
        <Textarea rows={5} className="font-mono text-[12px]" value={sample} onChange={(e) => setDatos(e.target.value)} aria-label={tr("Datos de prueba")} />
        {datos !== null ? (
          <button type="button" className="self-start text-meta text-accent hover:underline" onClick={() => setDatos(null)}>
            {tr("Volver al ejemplo de los campos")}
          </button>
        ) : null}
        {result ? (
          <div className="flex flex-col gap-2">
            {result.avisos?.map((a) => (
              <p key={a} className="flex items-start gap-1.5 text-meta text-warn">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden /> {a}
              </p>
            ))}
            <p className={cn("flex items-center gap-1.5 text-ui", result.ok ? "text-ok" : "text-danger")}>
              {result.ok ? <CheckCircle2 size={16} aria-hidden /> : <XCircle size={16} aria-hidden />}
              {result.error ? result.error : tr("{v1} HTTP {status} en {v3} s", { v1: result.ok ? "Respondió" : "Error", status: result.status, v3: (result.ms / 1000).toFixed(1) })}
            </p>
            {pretty ? <pre className="max-h-80 overflow-auto rounded border border-line bg-canvas p-2 font-mono text-[12px] leading-5 text-ink">{pretty}</pre> : null}
            {result.ok && result.data !== null && typeof result.data === "object" ? (
              <Button
                variant="secondary"
                size="sm"
                className="self-start"
                onClick={() => {
                  onChange(fieldsFromExample(result.data) as Field[]);
                  toast.success(tr("Respuesta usada como modelo. Completá qué significa cada campo y guardá."));
                }}
              >
                <Wand2 aria-hidden /> {tr("Usar esta respuesta como modelo")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </section>
    </>
  );
}

/** Lista de campos editable, con grupos y listas de grupos anidados. */
function FieldsEditor({ fields, onChange, depth = 0 }: { fields: Field[]; onChange: (f: Field[]) => void; depth?: number }) {
  const set = (i: number, patch: Partial<Field>) => onChange(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <div className={cn("flex flex-col gap-2", depth > 0 && "border-l-2 border-line pl-3")}>
      {fields.map((f, i) => {
        const nested = f.tipo === "grupo" || (f.tipo === "lista" && f.de === "grupo");
        const primitive = f.tipo !== "grupo" && f.tipo !== "lista";
        return (
          <div key={i} className="flex flex-col gap-2 rounded border border-line p-2">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={f.nombre}
                className="w-40 font-mono"
                placeholder="nombre_del_campo"
                onChange={(e) => set(i, { nombre: e.target.value.replace(/\s+/g, "_") })}
                aria-label={tr("Nombre del campo")}
              />
              <select
                className={cn(SELECT, "w-40")}
                value={f.tipo}
                aria-label={tr("Tipo")}
                onChange={(e) => {
                  const tipo = e.target.value as FieldType;
                  set(i, {
                    tipo,
                    de: tipo === "lista" ? (f.de ?? "texto") : undefined,
                    campos: tipo === "grupo" ? (f.campos?.length ? f.campos : [{ nombre: "campo", tipo: "texto" }]) : f.de === "grupo" && tipo === "lista" ? f.campos : undefined,
                  });
                }}
              >
                {FIELD_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
              {f.tipo === "lista" ? (
                <select
                  className={cn(SELECT, "w-40")}
                  value={f.de ?? "texto"}
                  aria-label={tr("Tipo de los elementos")}
                  onChange={(e) => {
                    const de = e.target.value as Exclude<FieldType, "lista">;
                    set(i, { de, campos: de === "grupo" ? (f.campos?.length ? f.campos : [{ nombre: "campo", tipo: "texto" }]) : undefined });
                  }}
                >
                  {FIELD_TYPES.filter((t) => t !== "lista").map((t) => (
                    <option key={t} value={t}>
                      {t === "grupo" ? tr("Grupos de campos") : TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              ) : null}
              <label className="flex items-center gap-1.5 text-meta text-ink">
                <input type="checkbox" checked={Boolean(f.obligatorio)} onChange={(e) => set(i, { obligatorio: e.target.checked })} />
                {tr("obligatorio")}
              </label>
              <Button variant="ghost" size="icon-sm" aria-label={tr("Quitar {nombre}", { nombre: f.nombre })} className="ml-auto" onClick={() => onChange(fields.filter((_, j) => j !== i))}>
                <Trash2 aria-hidden />
              </Button>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input value={f.descripcion ?? ""} className="flex-1" placeholder={tr("Qué es (lo lee el agente)")} onChange={(e) => set(i, { descripcion: e.target.value })} aria-label={tr("Descripción")} />
              {primitive ? (
                <Input
                  value={f.ejemplo === undefined || f.ejemplo === null ? "" : String(f.ejemplo)}
                  className="sm:w-44"
                  placeholder={f.tipo === "fecha" ? "2026-01-31" : f.tipo === "numero" ? "1500" : f.tipo === "si_no" ? tr("true / false") : tr("ejemplo")}
                  onChange={(e) => set(i, { ejemplo: e.target.value })}
                  aria-label={tr("Ejemplo")}
                />
              ) : null}
            </div>
            {nested ? <FieldsEditor fields={f.campos ?? []} onChange={(campos) => set(i, { campos })} depth={depth + 1} /> : null}
          </div>
        );
      })}
      <Button
        variant="ghost"
        size="sm"
        className="self-start"
        onClick={() => onChange([...fields, { nombre: tr("campo{v1}", { v1: fields.length + 1 }), tipo: "texto", obligatorio: false, descripcion: "" }])}
      >
        <Plus aria-hidden /> {tr("Agregar campo")}
      </Button>
    </div>
  );
}
