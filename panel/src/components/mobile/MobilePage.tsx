"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CheckCircle2, Cloud, FolderPlus, Loader2, LogOut, Mail, Monitor, QrCode, Smartphone, Trash2, TriangleAlert, UserRound, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type MobileStatus, studioMobile } from "@/lib/studio";
import { cn } from "@/lib/utils";
import { tr, intlLocale } from "@/i18n/text";

/**
 * Mobile: vincular la app del celular escaneando un código QR (lo normal: se muestra grande, solo, y se renueva solo).
 * La cuenta de opensoma (email y código), a la vista: une las PCs entre sí (los «pisos») y deja entrar al celular sin QR.
 * Otras formas: usar un puente propio en Cloudflare.
 */
export function MobilePage() {
  const api = studioMobile();
  const [status, setStatus] = useState<MobileStatus | null>(null);
  const [url, setUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [pairing, setPairing] = useState<{ vence: number; qr: string } | null>(null);
  const [pairError, setPairError] = useState<string | null>(null);
  // Celular recién vinculado: se muestra el "listo" en vez de otro QR
  const [linked, setLinked] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!api) return;
    let alive = true;
    let phones = -1;
    api.estado().then((s) => {
      if (!alive) return;
      phones = s.celulares.filter((c) => !c.visor).length;
      setStatus(s);
      setUrl(s.oficial ? "" : (s.puente ?? ""));
    });
    const off = api.onCambio((s) => {
      // Se vinculó un celular: listo, el código ya no sirve (otra PC que empieza a mirar no usa el código)
      const now = s.celulares.filter((c) => !c.visor);
      if (phones >= 0 && now.length > phones) {
        setPairing(null);
        setLinked(now.at(-1)?.nombre ?? tr("El celular"));
      }
      phones = now.length;
      setStatus(s);
    });
    return () => {
      alive = false;
      off();
    };
  }, [api]);

  const connected = status?.estado === "conectado";
  const expired = pairing ? now >= pairing.vence : false;

  // El QR aparece solo apenas opensoma está conectado, y se renueva solo cuando vence
  useEffect(() => {
    if (!api || !connected || linked || (pairing && !expired)) return;
    let alive = true;
    api
      .codigo()
      .then(async (c) => {
        // Lo que lee la app al escanear: a qué puente y a qué PC, con el código de un solo uso. Y para el cifrado de
        // punta a punta: la clave pública de esta PC y un secreto que no pasa por el puente (con él el celular prueba
        // que su clave es la suya)
        const payload = JSON.stringify({ v: 1, u: c.puente, p: c.pcId, c: c.codigo, ...(c.clave && c.secreto ? { k: c.clave, s: c.secreto } : {}) });
        const qr = await QRCode.toDataURL(payload, { margin: 2, width: 720, errorCorrectionLevel: "M" });
        if (!alive) return;
        setPairing({ vence: c.vence, qr });
        setPairError(null);
      })
      .catch((err) => alive && setPairError(err instanceof Error ? err.message : String(err)));
    return () => {
      alive = false;
    };
  }, [api, connected, linked, pairing, expired, retry]);

  useEffect(() => {
    if (!pairing) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [pairing]);

  if (!api) {
    return (
      <div className="p-6">
        <p className="text-ui text-ink-muted">{tr("La vinculación con el celular se hace desde opensoma (la app de escritorio).")}</p>
      </div>
    );
  }

  const save = async () => {
    setSaving(true);
    try {
      const s = await api.configurar(url);
      setStatus(s);
      setPairing(null);
      toast.success(url ? tr("Puente propio guardado: opensoma se está conectando") : s.puente ? tr("Volviste al puente de opensoma") : tr("Puente quitado"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };
  const left = pairing ? Math.max(0, Math.round((pairing.vence - now) / 1000)) : 0;

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto flex max-w-[900px] flex-col gap-4 p-4 sm:p-6">
        <header>
          <h1 className="flex items-center gap-2 text-[20px] font-semibold text-ink">
            <Smartphone size={20} className="text-accent" aria-hidden /> {tr("Mobile")}
          </h1>
          <p className="mt-1 max-w-3xl text-ui text-ink-muted">
            {tr("Con la app de opensoma en tu celular ves las sesiones, te llegan los avisos cuando el equipo necesita tu aprobación o tiene una consulta, y respondés desde ahí. Con tu cuenta de opensoma, además, cada PC mira las sesiones de las otras. Tu PC no abre ningún puerto: opensoma se conecta hacia afuera.")}
          </p>
        </header>

        {status && !status.puente ? (
          <section className="rounded-container border border-warn bg-warn-tint p-4 text-ui text-ink">
            {tr("Esta versión de opensoma no tiene el puente de opensoma configurado. Podés usar uno propio (abajo, en")} <strong>{tr("Otras formas")}</strong>).
          </section>
        ) : null}

        {/* Vincular: el código QR, grande y solo */}
        <section className="flex flex-col items-center gap-4 rounded-container border border-line bg-panel p-6 text-center">
          <div className="flex w-full flex-wrap items-center justify-center gap-2">
            <h2 className="text-[17px] font-semibold text-ink">{tr("Vincular un celular")}</h2>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-meta font-medium",
                connected ? "bg-ok-tint text-ok" : status?.estado === "error" ? "bg-danger-tint text-danger" : "bg-neutral-tint text-ink-muted",
              )}
            >
              {status?.estado === "conectando" ? <Loader2 size={12} className="animate-spin" aria-hidden /> : connected ? <CheckCircle2 size={12} aria-hidden /> : null}
              {connected ? tr("Conectado") : status?.estado === "conectando" ? tr("Conectando…") : status?.estado === "error" ? tr("Sin conexión") : tr("Desconectado")}
            </span>
          </div>

          {linked ? (
            <div className="flex flex-col items-center gap-3 py-6">
              <CheckCircle2 size={56} className="text-ok" aria-hidden />
              <p className="text-[17px] font-semibold text-ink">{tr("¡Listo!")} {linked} {tr("quedó vinculado.")}</p>
              <p className="text-ui text-ink-muted">{tr("Ya podés ver las sesiones y recibir los avisos en el celular.")}</p>
              <Button variant="secondary" onClick={() => setLinked(null)}>
                <QrCode aria-hidden /> {tr("Vincular otro celular")}
              </Button>
            </div>
          ) : !connected ? (
            <p className="py-10 text-ui text-ink-muted">{status?.error ?? tr("Esperando la conexión con el puente…")}</p>
          ) : pairing ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pairing.qr} alt={tr("Código QR para vincular el celular")} width={340} height={340} className="rounded-xl bg-white p-3 shadow-lg" />
              <p className="max-w-md text-ui text-ink">
                {tr("Abrí la app")} <strong>{tr("opensoma")}</strong> {tr("en tu celular y escaneá este código.")}
              </p>
              <p className="text-meta text-ink-faint">
                {tr("Sirve una sola vez · se renueva solo en")} {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
              </p>
            </>
          ) : (
            <div className="flex flex-col items-center gap-2 py-10">
              {pairError ? (
                <>
                  <p className="flex items-center gap-1.5 text-ui text-danger">
                    <TriangleAlert size={14} aria-hidden /> {pairError}
                  </p>
                  <Button variant="secondary" size="sm" onClick={() => (setPairError(null), setRetry((n) => n + 1))}>
                    {tr("Reintentar")}
                  </Button>
                </>
              ) : (
                <Loader2 className="animate-spin text-ink-faint" aria-hidden />
              )}
            </div>
          )}
        </section>

        {/* La cuenta, a la vista: es lo que une las PCs (los «pisos») y deja entrar al celular sin QR. Antes estaba
            plegada en «Otras formas» y no se encontraba cómo vincular otra PC. */}
        {status?.puente ? (
          <section className="rounded-container border border-line bg-panel p-4">
            <AccountCard api={api} status={status} connected={connected} onStatus={setStatus} />
          </section>
        ) : null}

        <section className="rounded-container border border-line bg-panel p-4">
          <h2 className="text-[15px] font-semibold text-ink">{tr("Celulares y PCs vinculados")}</h2>
          {status?.celulares.length ? (
            <ul className="mt-2 divide-y divide-line">
              {status.celulares.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2">
                  {c.visor ? <Monitor size={16} className="text-ink-faint" aria-hidden /> : <Smartphone size={16} className="text-ink-faint" aria-hidden />}
                  <span className="text-ui font-medium text-ink">{c.nombre}</span>
                  {c.visor && (
                    <span className="rounded-full border border-line px-2 text-meta text-ink-muted" title={tr("Otra PC que ve las sesiones de esta como otro piso. Puede aprobar, pedir cambios, detener o retomar según el permiso de su dueño; nada más.")}>
                      {c.miembro ? tr("otra PC · de {who}", { who: c.miembro }) : tr("otra PC · de tu cuenta")}
                    </span>
                  )}
                  {c.cifrado ? (
                    <span
                      className={cn("inline-flex items-center gap-1 rounded-full border px-2 text-meta", c.comprobado ? "border-ok text-ok" : "border-line text-ink-muted")}
                      title={
                        c.comprobado
                          ? tr("Cifrado de punta a punta, comprobado con el código QR: el puente no puede leer ni cambiar lo que se piden.")
                          : tr("Cifrado de punta a punta. Para estar seguro de que nadie cambió las claves en el camino, compará este código con el que muestra ese dispositivo.")
                      }
                    >
                      <Lock size={11} aria-hidden /> {c.comprobado ? tr("cifrado · comprobado") : tr("cifrado · código {code}", { code: c.codigoSeguridad ?? "—" })}
                    </span>
                  ) : (
                    <span className="rounded-full border border-warn px-2 text-meta text-warn" title={tr("Este dispositivo tiene una versión anterior de la app: lo que pide pasa por el puente sin cifrar. Se cifra solo cuando la actualice.")}>
                      {tr("sin cifrar")}
                    </span>
                  )}
                  <span className="text-meta text-ink-faint">{tr("desde")} {new Date(c.desde).toLocaleDateString(intlLocale())}</span>
                  <Button
                    className="ml-auto"
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await api.desvincular(c.id);
                      toast.success(tr("{nombre} quedó desvinculado", { nombre: c.nombre }));
                    }}
                  >
                    <Trash2 aria-hidden /> {tr("Desvincular")}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-meta text-ink-faint">{tr("Todavía no vinculaste ningún celular.")}</p>
          )}
        </section>

        <ProjectsFolder api={api} />

        <details className="rounded-container border border-line bg-panel p-4" open={status ? !status.oficial : false}>
          <summary className="cursor-pointer text-[15px] font-semibold text-ink">{tr("Otras formas")}</summary>

          <div className="mt-3 border-t border-line pt-3">
            <div className="flex items-center gap-2">
              <Cloud size={16} className="text-accent" aria-hidden />
              <h3 className="text-ui font-semibold text-ink">{tr("Usar mi propio puente")}</h3>
            </div>
            <p className="mt-1 text-meta text-ink-muted">
              {tr("Para empresas que prefieren que nada pase por servidores de terceros: publicás tu puente en tu cuenta de Cloudflare (gratis) y lo pegás acá. Vacío = el puente de opensoma.")}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://opensoma-puente.tu-cuenta.workers.dev" className="min-w-[260px] flex-1 font-mono text-[12.5px]" />
              <Button onClick={save} disabled={saving} variant="secondary">
                {saving ? <Loader2 className="animate-spin" aria-hidden /> : null} {tr("Guardar")}
              </Button>
            </div>
            <p className="mt-2 text-meta text-ink-muted">
              {tr("Cómo publicarlo: en")} <span className="font-mono">opensoma/mobile/bridge</span> {tr("corré")} <span className="font-mono">{tr("npx wrangler login")}</span> {tr("y")}{" "}
              <span className="font-mono">{tr("npm run deploy")}</span> {tr("(guía completa: docs/es/guia/08-celular-puente.md).")}
            </p>
          </div>
        </details>
      </div>
    </div>
  );
}

/** Entrar con la cuenta de opensoma: email → código de 6 dígitos que llega por email → listo. */
function AccountCard({
  api,
  status,
  connected,
  onStatus,
}: {
  api: NonNullable<ReturnType<typeof studioMobile>>;
  status: MobileStatus;
  connected: boolean;
  onStatus: (s: MobileStatus) => void;
}) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <div className="flex flex-wrap items-center gap-2">
        <UserRound size={16} className="text-accent" aria-hidden />
        <h2 className="text-[15px] font-semibold text-ink">{tr("Tu cuenta de opensoma: tus PCs y el celular")}</h2>
        <span
          className={cn(
            "ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-meta font-medium",
            connected ? "bg-ok-tint text-ok" : status.estado === "error" ? "bg-danger-tint text-danger" : "bg-neutral-tint text-ink-muted",
          )}
        >
          {status.estado === "conectando" ? <Loader2 size={12} className="animate-spin" aria-hidden /> : connected ? <CheckCircle2 size={12} aria-hidden /> : null}
          {connected ? tr("Conectado") : status.estado === "conectando" ? tr("Conectando…") : status.estado === "error" ? tr("Sin conexión") : tr("Desconectado")}
        </span>
      </div>
      {status.error && status.estado === "error" ? (
        <p className="mt-2 flex items-start gap-1.5 text-meta text-danger">
          <TriangleAlert size={13} className="mt-0.5 shrink-0" aria-hidden /> {status.error}
        </p>
      ) : null}

      {status.cuenta ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-ui text-ink">
            {tr("Entraste como")} <strong>{status.cuenta}</strong>{tr(". Entrá con el mismo email en tus otras PCs: en el")} <strong>{tr("Inicio")}</strong> {tr("de opensoma aparecen en")} <strong>{tr("Otros pisos")}</strong> {tr("y en la")} <strong>{tr("Oficina")}</strong>{tr(", en el selector")} <strong>{tr("Piso")}</strong> {tr("(solo mirar). En la app del celular, con el mismo email, ves esta PC.")}
          </p>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => run(async () => onStatus(await api.salir()))}>
            <LogOut aria-hidden /> {tr("Cerrar sesión")}
          </Button>
        </div>
      ) : !sent ? (
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api.pedirCodigo(email);
              setSent(true);
              toast.success(tr("Te mandamos un código por email"));
            });
          }}
        >
          <p className="text-ui text-ink-muted">
            {tr("Para")} <strong>{tr("vincular tus PCs")}</strong> {tr("entre sí (cada una mira las sesiones de las otras, como pisos de una oficina) entrá con el mismo email en cada PC: te llega un código de 6 dígitos (sin contraseñas). En el celular también podés entrar con ese email en vez del QR.")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@email.com" className="min-w-[240px] flex-1" autoComplete="email" />
            <Button type="submit" disabled={busy || !connected || !email.includes("@")}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Mail aria-hidden />} {tr("Enviarme el código")}
            </Button>
          </div>
          {!connected ? <p className="text-meta text-ink-faint">{tr("Esperando la conexión con el puente…")}</p> : null}
        </form>
      ) : (
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              onStatus(await api.entrar(email, code));
              setSent(false);
              setCode("");
              toast.success(tr("Listo: esta PC quedó en tu cuenta"));
            });
          }}
        >
          <p className="text-ui text-ink">
            {tr("Escribí el código que te llegó a")} <strong>{email}</strong> {tr("(vence en 10 minutos; mirá también en spam).")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="123456"
              inputMode="numeric"
              autoComplete="one-time-code"
              className="w-40 font-mono text-[18px] tracking-[0.3em]"
              autoFocus
            />
            <Button type="submit" disabled={busy || code.length !== 6}>
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : null} {tr("Entrar")}
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setSent(false)}>
              {tr("Cambiar el email")}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

/** Dónde se crean los proyectos nuevos que se piden desde el celular (el celular solo manda el nombre). */
function ProjectsFolder({ api }: { api: NonNullable<ReturnType<typeof studioMobile>> }) {
  const [dir, setDir] = useState<string | null>(null);
  useEffect(() => {
    api.carpeta().then(setDir).catch(() => {});
  }, [api]);
  return (
    <section className="rounded-container border border-line bg-panel p-4">
      <div className="flex flex-wrap items-center gap-2">
        <FolderPlus size={16} className="text-accent" aria-hidden />
        <h2 className="text-[15px] font-semibold text-ink">{tr("Proyectos nuevos desde el celular")}</h2>
        <Button
          className="ml-auto"
          variant="secondary"
          size="sm"
          onClick={async () => {
            try {
              setDir(await api.elegirCarpeta());
            } catch (err) {
              toast.error(err instanceof Error ? err.message : String(err));
            }
          }}
        >
          {tr("Cambiar carpeta")}
        </Button>
      </div>
      <p className="mt-2 text-meta text-ink-muted">
        {tr("Desde la app podés crear un proyecto nuevo escribiendo solo su nombre: se crea como una carpeta adentro de esta, ya preparado para armar el equipo. Desde el celular no se puede crear nada fuera de ahí.")}
      </p>
      <p className="mt-2 break-all font-mono text-[12.5px] text-ink">{dir ?? "…"}</p>
    </section>
  );
}
