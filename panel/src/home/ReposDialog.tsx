import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";
import { listText } from "./format";
import { VISIBILITY } from "./Header";
import { SignIn } from "./SignIn";
import { Alert, Faint, Pill, useAsk, type AlertKind } from "./ui";
import { reason, studio, type ProbeStep, type Repo } from "./studio";

// Cada paso de la prueba de conexión, con lo que se le dice a la persona si anda y si no
const stepText = (id: string, ok: boolean) =>
  (
    ({
      llega: [tr("Se llega al repositorio"), tr("No se pudo llegar al repositorio")],
      privado: [tr("Es privado"), tr("Es público: lo de opensoma tiene que ir en un repositorio privado")],
      escribe: [tr("Se puede escribir"), tr("No se pudo escribir")],
      arbitra: [tr("Dos PCs no se pueden pisar"), tr("No sirve para varias PCs")],
      borra: [tr("Se borró lo de la prueba"), tr("No se pudo borrar lo de la prueba")],
    }) as Record<string, [string, string]>
  )[id]?.[ok ? 0 : 1] ?? id;

/** Los proyectos que un repositorio ya tiene anotados (se leen del servidor: tarda un momento). */
function RepoProjects({ repo }: { repo: Repo }) {
  const [state, setState] = useState<{ names?: string[]; error?: string }>({});
  useEffect(() => {
    let alive = true;
    studio?.repositorios
      ?.proyectos(repo.id)
      .then((r) => alive && setState({ names: r.proyectos.map((p) => p.name) }))
      .catch((err) => alive && setState({ error: reason(err) }));
    return () => {
      alive = false;
    };
  }, [repo.id]);
  if (state.error)
    return (
      <p className="text-meta text-danger">
        {tr("No se pudieron leer sus proyectos: {error}", {
          error: state.error,
        })}
      </p>
    );
  if (!state.names) return <Faint>{tr("Buscando los proyectos…")}</Faint>;
  return (
    <Faint>
      {state.names.length
        ? tr("{n, plural, one {# proyecto} other {# proyectos}}: {names}", {
            n: state.names.length,
            names: listText(state.names),
          })
        : tr("Todavía no tiene proyectos. Abrí uno y conectalo desde su Configuración.")}
    </Faint>
  );
}

type Result = { kind: AlertKind; title: string; text: string } | null;

/**
 * El repositorio de opensoma: donde va lo que opensoma comparte entre las PCs. Se conecta acá, antes de crear o abrir
 * un proyecto; cada proyecto elige después cuál usa (en su Configuración). Antes de conectarlo se prueba, y «Listo»
 * se habilita recién cuando la prueba dio bien.
 */
type Props = {
  onClose: () => void;
  repos: Repo[];
  onRepos: (r: Repo[]) => void;
};
export function ReposDialog({ open, ...props }: Props & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[calc(100vh-2rem)] overflow-y-auto sm:max-w-xl">
        {open ? <Body {...props} /> : null}
      </DialogContent>
    </Dialog>
  );
}

// Lo de adentro vive solo mientras el diálogo está abierto: cada vez que se abre arranca de cero
function Body({ onClose, repos, onRepos }: Props) {
  const ask = useAsk();
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  // La cuenta para entrar, si la PC no tiene una en git. La clave vive solo acá hasta que se manda: no se guarda en
  // la pantalla ni vuelve de la app
  const [user, setUser] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState<ProbeStep[]>([]);
  const [result, setResult] = useState<Result>(null);
  const [done, setDone] = useState(false);
  const [listError, setListError] = useState("");
  // La invitación que se está mostrando: de qué repositorio y su código
  const [invite, setInvite] = useState<{ id: string; code: string; copied: boolean } | null>(null);

  // Armar la invitación de un repositorio y dejarla copiada
  async function share(r: Repo) {
    try {
      const { codigo } = await studio!.repositorios!.invitacion!(r.id);
      const copied = await navigator.clipboard.writeText(codigo).then(
        () => true,
        () => false,
      );
      setInvite({ id: r.id, code: codigo, copied });
    } catch (err) {
      ask({ kind: "error", title: tr("No se pudo armar la invitación"), text: reason(err), accept: tr("Entendido"), cancel: false });
    }
  }

  // Lo que se escribe o se pega en la dirección: si es una invitación de otra PC, se abre y completa el formulario
  async function typed(value: string) {
    // Con o sin el «opensoma:» del principio (al copiarla de un chat es fácil dejarlo afuera)
    const invite = value.trim().startsWith("opensoma:") || /^eyJ2[\w-]{20,}$/.test(value.trim());
    if (!invite || !studio?.repositorios?.abrirInvitacion) return setUrl(value);
    setUrl("");
    try {
      const r = await studio.repositorios.abrirInvitacion(value.trim());
      // Lo que vuelve de la app se comprueba antes de ponerlo en la pantalla: una respuesta sin dirección no puede
      // dejar el inicio en blanco
      if (typeof r?.url !== "string" || !r.url) throw new Error(tr("La invitación no trajo la dirección del repositorio. Pedila de nuevo."));
      setUrl(r.url);
      if (typeof r.nombre === "string" && r.nombre) setName(r.nombre);
      setSteps([]);
      setResult({ kind: "ok", title: tr("Invitación leída"), text: tr("Ya está todo cargado. Si esta PC todavía no entra a ese servidor, iniciá sesión; después tocá Probar y conectar.") });
    } catch (err) {
      setSteps([]);
      setResult({ kind: "error", title: tr("No se pudo leer la invitación"), text: reason(err) });
    }
  }

  useEffect(() => {
    studio?.repositorios
      ?.lista()
      .then((r) => onRepos(r.repos))
      .catch((err) => setListError(reason(err)));
  }, [onRepos]);

  // Borra lo que dejó una prueba anterior: cambió con qué se entra, y ese resultado ya no dice nada
  const forget = () => {
    setSteps([]);
    setResult(null);
  };

  async function connect() {
    if (!url.trim() || busy) return;
    // Usuario y clave van juntos: con uno solo no se puede entrar
    if (Boolean(user.trim()) !== Boolean(secret.trim())) {
      setSteps([]);
      setResult({ kind: "aviso", title: tr("Falta un dato de la cuenta"), text: tr("Para entrar con una cuenta hacen falta el usuario y la clave de acceso. Si esta PC ya entra con git, dejá los dos vacíos.") });
      return;
    }
    setBusy(true);
    setSteps([]);
    setResult(null);
    try {
      const r = await studio!.repositorios!.conectar(url.trim(), name.trim() || null, user.trim() ? { usuario: user.trim(), clave: secret.trim() } : undefined);
      // La clave no queda en la pantalla, haya salido bien o mal
      setSecret("");
      setSteps(r.steps ?? []);
      if (r.ok) {
        // Que quede dicho con todas las letras: está conectado y se comprobó que es privado
        setResult({
          kind: "ok",
          title: tr("«{name}» quedó conectado en esta PC", {
            name: r.repo.name,
          }),
          text: r.repo.visibility === "local" ? tr("La prueba de conexión dio bien.") : tr("La prueba de conexión dio bien y se comprobó que es privado."),
        });
        setUrl("");
        setName("");
        setUser("");
        onRepos(r.repos);
        setDone(true);
      } else if (r.steps?.find((p) => !p.ok)?.id === "privado") {
        // Un repositorio público no es una falla de la conexión: es un cuidado (ámbar). Lo demás, error (rojo)
        setResult({
          kind: "aviso",
          title: tr("No se conectó: el repositorio es público"),
          text: tr("Lo de opensoma tiene que ir en un repositorio privado. Hacelo privado en el servidor y probá de nuevo."),
        });
      } else
        setResult({
          kind: "error",
          title: tr("No se conectó"),
          text: tr("Falló un paso de la prueba. Abajo está cuál y por qué."),
        });
    } catch (err) {
      setResult({
        kind: "error",
        title: tr("No se conectó"),
        text: reason(err),
      });
    } finally {
      setBusy(false);
    }
  }

  async function remove(r: Repo) {
    const yes = await ask({
      title: tr("¿Quitar «{name}» de esta PC?", { name: r.name }),
      text: tr("No se borra nada en el servidor. Los proyectos que lo usan dejan de compartir hasta que lo conectes de nuevo."),
      accept: tr("Quitar"),
    });
    if (!yes) return;
    try {
      onRepos((await studio!.repositorios!.quitar(r.id)).repos);
      setSteps([]);
      setResult({
        kind: "ok",
        title: tr("Se quitó «{name}» de esta PC", { name: r.name }),
        text: tr("En el servidor no se borró nada."),
      });
    } catch (err) {
      ask({
        kind: "error",
        title: tr("No se pudo quitar"),
        text: reason(err),
        accept: tr("Entendido"),
        cancel: false,
      });
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{tr("Repositorio de opensoma")}</DialogTitle>
        <DialogDescription>
          {tr("Es el repositorio de git donde va lo que opensoma comparte entre las PCs: el backlog, los sprints, las decisiones y la memoria. Tiene que ser privado. El trabajo de cada proyecto puede estar en otro lado.")}{" "}
          {tr("Con una sola PC no hace falta conectar ninguno.")}
        </DialogDescription>
      </DialogHeader>

      <div>
        <h3 className="mb-1.5 text-ui font-semibold text-ink">{tr("Conectados en esta PC")}</h3>
        <ul className="grid gap-2">
          {listError ? <li className="text-ui text-danger">{listError}</li> : null}
          {repos.length ? (
            repos.map((r) => (
              <li key={r.id} className="rounded-lg border border-line px-3 py-2">
                <div className="flex items-center gap-2">
                  <b className="min-w-0 flex-1 truncate text-ui text-ink">{r.name}</b>
                  <Pill tone={r.visibility === "public" ? "mal" : "ok"}>{r.visibility === "public" ? tr("Público: no se sube nada") : (VISIBILITY[r.visibility]?.() ?? r.visibility)}</Pill>
                  {r.visibility !== "local" && studio?.repositorios?.invitacion ? (
                    <Button variant="secondary" size="sm" onClick={() => share(r)}>
                      {tr("Invitar otra PC")}
                    </Button>
                  ) : null}
                  <Button variant="secondary" size="sm" onClick={() => remove(r)}>
                    {tr("Quitar")}
                  </Button>
                </div>
                <Faint className="break-all">{r.where}</Faint>
                {r.signInAgain ? (
                  <p className="text-meta text-warn">{tr("La sesión de {user} venció o fue revocada. Escribí abajo la dirección de este repositorio e iniciá sesión de nuevo.", { user: r.account ?? "" })}</p>
                ) : (
                  <Faint>{r.account ? (r.signIn ? tr("Entra como {user} (sesión iniciada en opensoma)", { user: r.account }) : tr("Entra como {user} (cuenta cargada en opensoma)", { user: r.account })) : r.visibility === "local" ? null : tr("Entra con la cuenta de git de esta PC")}</Faint>
                )}
                <RepoProjects repo={r} />
                {invite?.id === r.id ? (
                  <div className="mt-2 grid gap-1 rounded-lg border border-line p-2">
                    <p className="text-meta text-ink">
                      <b>{invite.copied ? tr("Invitación copiada.") : tr("Copiá esta invitación.")}</b> {tr("Pasásela a la otra PC: ahí se pega en «Conectar uno», en lugar de la dirección. No lleva ninguna clave: cada PC entra con su propia cuenta.")}
                    </p>
                    <code className="max-h-16 overflow-y-auto font-mono text-meta break-all text-ink-muted select-all">{invite.code}</code>
                  </div>
                ) : null}
              </li>
            ))
          ) : (
            <li className="text-ui text-ink-faint">{tr("Todavía no conectaste ninguno.")}</li>
          )}
        </ul>
      </div>

      <div className="grid gap-2">
        <h3 className="text-ui font-semibold text-ink">{tr("Conectar uno")}</h3>
        <Input
          value={url}
          onChange={(e) => void typed(e.target.value)}
          spellCheck={false}
          autoComplete="off"
          placeholder={tr("https://servidor/organizacion/repositorio.git, o la invitación de otra PC")}
          aria-label={tr("Dirección del repositorio")}
          onKeyDown={(e) => e.key === "Enter" && connect()}
        />
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={tr("Nombre (por ejemplo, el del área)")} aria-label={tr("Nombre")} onKeyDown={(e) => e.key === "Enter" && connect()} />
        <Faint>{tr("Antes de conectarlo opensoma lo prueba y borra lo que usó para probar.")}</Faint>
        <h4 className="mt-1 text-ui font-semibold text-ink">{tr("Cuenta para entrar (opcional)")}</h4>
        <SignIn url={url.trim()} disabled={busy} onRepos={onRepos} onStart={forget} onSignedIn={() => void connect()} />
        <Faint>{tr("O con un usuario y una clave de acceso:")}</Faint>
        <div className="grid gap-2 sm:grid-cols-2">
          <Input value={user} onChange={(e) => setUser(e.target.value)} maxLength={200} spellCheck={false} autoComplete="off" placeholder={tr("Usuario")} aria-label={tr("Usuario")} onKeyDown={(e) => e.key === "Enter" && connect()} />
          <Input value={secret} onChange={(e) => setSecret(e.target.value)} type="password" maxLength={4000} spellCheck={false} autoComplete="new-password" placeholder={tr("Clave de acceso (token)")} aria-label={tr("Clave de acceso (token)")} onKeyDown={(e) => e.key === "Enter" && connect()} />
        </div>
        <Faint>{tr("Si esta PC ya entra a ese servidor con git, no hace falta ninguna de las dos cosas. La clave de acceso se crea en el servidor, con permiso para leer y escribir en ese repositorio. Todo se guarda cifrado en esta PC y se usa solo para ese repositorio. Sirve para direcciones https.")}</Faint>
      </div>

      {result ? (
        <Alert kind={result.kind} title={result.title}>
          {result.text}
        </Alert>
      ) : null}
      {steps.length ? (
        <ul className="grid gap-1.5 text-ui">
          {steps.map((p) => (
            <li key={p.id} className="flex items-start gap-2">
              <span className={cn("mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full text-white", p.ok ? "bg-ok" : "bg-danger")}>{p.ok ? <Check size={11} aria-hidden /> : <X size={11} aria-hidden />}</span>
              <span className={p.ok ? "text-ink" : "text-danger"}>
                <b className="font-semibold">{stepText(p.id, p.ok)}</b>
                {p.ok || !p.detail ? null : <span className="text-ink-muted"> — {p.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <DialogFooter>
        <Button variant="secondary" onClick={onClose}>
          {tr("Cerrar")}
        </Button>
        {/* «Listo» recién se habilita cuando una prueba de conexión dio bien; hasta ahí el botón principal es probar */}
        <Button variant={done ? "secondary" : "primary"} disabled={busy || !url.trim()} onClick={connect}>
          {busy ? tr("Probando…") : tr("Probar y conectar")}
        </Button>
        <Button variant={done ? "primary" : "secondary"} disabled={!done} title={done ? undefined : tr("Se habilita cuando la prueba de conexión da bien")} onClick={onClose}>
          {tr("Listo")}
        </Button>
      </DialogFooter>
    </>
  );
}
