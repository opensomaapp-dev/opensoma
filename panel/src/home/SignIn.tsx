import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { tr } from "@/i18n/text";
import { Alert, Faint } from "./ui";
import { reason, studio, type Repo, type SignInState } from "./studio";

type Waiting = { code: string; page: string; provider: string };

/**
 * **Iniciar sesión con el navegador** para entrar al repositorio de la dirección que se está por conectar (GitHub o
 * GitLab, también en un servidor propio). opensoma abre la página del servidor, la persona escribe ahí el código que
 * se ve acá y confirma con su cuenta; el acceso queda guardado cifrado en esta PC. Igual en Windows, macOS y Linux.
 *
 * Si opensoma todavía no está registrado como aplicación en ese servidor, pide el identificador que da el servidor al
 * registrarla (lo carga una vez quien administra; no es una clave).
 */
export function SignIn({ url, disabled, onRepos, onStart, onSignedIn }: { url: string; disabled?: boolean; onRepos: (r: Repo[]) => void; onStart?: () => void; onSignedIn?: () => void }) {
  const [state, setState] = useState<SignInState | null>(null);
  const [waiting, setWaiting] = useState<Waiting | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: "ok" | "aviso" | "error"; title: string; text?: string } | null>(null);
  const [askApp, setAskApp] = useState(false);
  const [client, setClient] = useState("");
  // La dirección para la que se está esperando: si la persona la cambia en el medio, lo que llegue ya no es de esta
  const current = useRef(url);

  // Cómo se puede entrar a esa dirección (un momento después de que se deja de escribir)
  const https = /^https?:\/\/\S+\/\S+/i.test(url);
  useEffect(() => {
    current.current = url;
    if (!https) return;
    let alive = true;
    const soon = setTimeout(() => {
      studio?.repositorios?.sesion
        ?.estado(url)
        .then((s) => {
          if (!alive) return;
          setState(s);
          setAskApp(false);
          setNote(null);
        })
        .catch(() => alive && setState(null));
    }, 400);
    return () => {
      alive = false;
      clearTimeout(soon);
    };
  }, [url, https]);

  // Al cerrar el diálogo con una sesión a medio iniciar, se deja de esperar
  useEffect(() => () => void (current.current && studio?.repositorios?.sesion?.cancelar(current.current).catch(() => {})), []);

  const api = studio?.repositorios?.sesion;
  if (!https || !api || !state?.https) return null;
  const account = state.account;
  const provider = state.providerName ?? tr("el navegador");

  async function start() {
    if (busy) return;
    setBusy(true);
    setNote(null);
    // Lo que había quedado en la pantalla de una prueba anterior ya no vale: se está entrando de otra manera
    onStart?.();
    const asked = url;
    try {
      const r = await api!.iniciar(asked);
      if (r.needsApp) return setAskApp(true);
      setWaiting({ code: r.userCode!, page: r.verificationUri!, provider: r.providerName! });
      const done = await api!.esperar(asked);
      if (current.current !== asked) return;
      if (done.estado) setState(done.estado);
      if (done.repos) onRepos(done.repos);
      if (done.ok) {
        setNote({ kind: "ok", title: tr("Sesión iniciada como {user}", { user: done.user ?? "" }) });
        // Con la sesión iniciada sigue solo: prueba y conecta (un paso menos, y no queda un error viejo al lado)
        onSignedIn?.();
      }
      else if (done.reason === "rechazado") setNote({ kind: "aviso", title: tr("No se inició sesión"), text: tr("En el navegador se canceló el pedido.") });
      else if (done.reason === "vencio") setNote({ kind: "aviso", title: tr("El código venció"), text: tr("Tocá de nuevo el botón para pedir otro.") });
    } catch (err) {
      if (current.current === asked) setNote({ kind: "error", title: tr("No se pudo iniciar sesión"), text: reason(err) });
    } finally {
      setWaiting(null);
      setBusy(false);
    }
  }

  async function saveApp() {
    setBusy(true);
    setNote(null);
    let saved = false;
    try {
      setState(await api!.app(url, client.trim()));
      setAskApp(false);
      setClient("");
      saved = true;
    } catch (err) {
      setNote({ kind: "error", title: tr("No se pudo guardar"), text: reason(err) });
    } finally {
      setBusy(false);
    }
    // Guardado el identificador, sigue solo: abre el navegador para iniciar sesión (un paso menos para la persona)
    if (saved) void start();
  }

  async function signOut() {
    setBusy(true);
    try {
      const r = await api!.cerrar(url);
      setState(r.estado);
      onRepos(r.repos);
      setNote({ kind: "ok", title: tr("Sesión cerrada en esta PC"), text: tr("Para sacarle el permiso a opensoma del todo, revocalo también en tu cuenta del servidor.") });
    } catch (err) {
      setNote({ kind: "error", title: tr("No se pudo cerrar la sesión"), text: reason(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2">
      {waiting ? (
        <Alert kind="aviso" title={tr("Confirmá en el navegador")}>
          {tr("Se abrió la página de {provider}. Escribí ahí este código y aceptá con tu cuenta:", { provider: waiting.provider })}
          <code className="my-1.5 block font-mono text-[22px] font-semibold tracking-widest text-ink select-all">{waiting.code}</code>
          <span className="break-all">{waiting.page}</span>
          <span className="mt-2 flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => void api.cancelar(url)}>
              {tr("Cancelar")}
            </Button>
          </span>
        </Alert>
      ) : account && !account.invalid ? (
        <div className="flex flex-wrap items-center gap-2">
          <Faint className="min-w-0 flex-1">{account.provider ? tr("Sesión iniciada en {host} como {user}.", { host: state.host ?? "", user: account.user }) : tr("Esta PC entra a {host} como {user}, con una clave de acceso.", { host: state.host ?? "", user: account.user })}</Faint>
          <Button variant="secondary" size="sm" disabled={busy || disabled} onClick={signOut}>
            {account.provider ? tr("Cerrar sesión") : tr("Sacar la cuenta")}
          </Button>
        </div>
      ) : askApp ? (
        <div className="grid gap-2 rounded-lg border border-line p-3">
          <p className="text-ui text-ink">
            <b>{state.ownApp ? tr("Cambiar el identificador de opensoma en {host}.", { host: state.host ?? "" }) : tr("opensoma todavía no está registrado en {host}.", { host: state.host ?? "" })}</b> {tr("Quien administra ese servidor lo registra una vez como aplicación y el servidor le da un identificador. No es una clave: se puede compartir con las demás PCs. Si el servidor es GitHub o GitLab lo averigua opensoma.")}
          </p>
          <div className="grid gap-2">
            <Input value={client} onChange={(e) => setClient(e.target.value)} maxLength={200} spellCheck={false} autoComplete="off" placeholder={tr("Identificador de la aplicación (Client ID)")} aria-label={tr("Identificador de la aplicación (Client ID)")} />
          </div>
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || !client.trim()} onClick={saveApp}>
              {tr("Guardar e iniciar sesión")}
            </Button>
            <Button variant="secondary" size="sm" disabled={busy} onClick={() => setAskApp(false)}>
              {tr("Cancelar")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" disabled={busy || disabled} onClick={state.needsApp ? () => setAskApp(true) : start}>
            {busy ? tr("Un momento…") : tr("Iniciar sesión con {provider}", { provider })}
          </Button>
          {account?.invalid ? <Faint className="text-warn">{tr("La sesión venció o fue revocada: iniciala de nuevo.")}</Faint> : null}
          {state.ownApp ? (
            <button type="button" className="text-meta text-ink-faint underline" onClick={() => setAskApp(true)}>
              {tr("Cambiar el registro de este servidor")}
            </button>
          ) : null}
        </div>
      )}
      {note ? (
        <Alert kind={note.kind} title={note.title}>
          {note.text}
        </Alert>
      ) : null}
    </div>
  );
}
