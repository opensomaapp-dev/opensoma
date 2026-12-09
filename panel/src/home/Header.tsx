import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n/text";
import { listText } from "./format";
import { PhoneDialog } from "./PhoneDialog";
import { ReposDialog } from "./ReposDialog";
import { studio, type PhoneState, type Repo, type Theme } from "./studio";

const selectClass = "h-control rounded border border-line-strong bg-surface px-2 text-ui text-ink";

/**
 * Un botón del inicio que además muestra su estado (el repositorio de opensoma, el celular): punto, rótulo, nombre y
 * una etiqueta. En rojo cuando algo anda mal.
 */
function StatusButton({ label, name, tag, bad, title, onClick }: { label: string; name: string; tag: string; bad: boolean; title: string; onClick: () => void }) {
  return (
    <Button variant="secondary" title={title} onClick={onClick} className={cn("gap-2", bad && "border-danger")}>
      <span className={cn("size-2 rounded-full", bad ? "bg-danger" : "bg-ok")} />
      <span className="font-normal text-ink-muted">{label}</span>
      <b className="max-w-56 truncate font-semibold">{name}</b>
      <span className={cn("rounded-full bg-surface-sunk px-2 py-0.5 text-[11px] font-semibold", bad ? "text-danger" : "text-ok")}>{tag}</span>
    </Button>
  );
}

const Labeled = ({ label, title, children }: { label: string; title: string; children: ReactNode }) => (
  <label title={title} className="flex items-center gap-2 text-ui text-ink-muted">
    {label}
    {children}
  </label>
);

export const phoneTag = (s: PhoneState | null) => (s?.estado === "conectado" ? tr("Conectado") : s?.estado === "conectando" ? tr("Conectando…") : tr("Sin conexión"));
export const VISIBILITY: Record<string, () => string> = {
  private: () => tr("Privado"),
  local: () => tr("Carpeta"),
  public: () => tr("Público"),
};

/** El encabezado del inicio: abrir o crear un proyecto, el celular, el repositorio de opensoma, el tema y el idioma. */
export function Header({ onOpen }: { onOpen: (dir: string) => void }) {
  const [phone, setPhone] = useState<PhoneState | null>(null);
  const [repos, setRepos] = useState<Repo[]>([]);
  const [dialog, setDialog] = useState<"phone" | "repos" | null>(null);
  const [theme, setTheme] = useState<Theme>("sistema");

  useEffect(() => {
    // Al abrir opensoma los botones ya dicen a qué está conectada la PC (lo de esta PC, sin ir a la red)
    studio?.movil
      ?.estado()
      .then(setPhone)
      .catch(() => {});
    studio?.repositorios
      ?.lista()
      .then((r) => setRepos(r.repos))
      .catch(() => {});
    studio
      ?.tema?.()
      .then(setTheme)
      .catch(() => {});
    // Se vinculó un celular o cambió la conexión con el puente
    return studio?.movil?.onCambio?.(setPhone);
  }, []);

  const pick = async (title: string) => {
    const dir = await studio?.pick(title);
    if (dir) onOpen(dir);
  };
  const phones = phone?.celulares ?? [];
  const phoneOk = phone?.estado === "conectado";
  const publicRepo = repos.find((r) => r.visibility === "public");
  const shown = publicRepo ?? repos[0];

  return (
    <header className="flex flex-col gap-5">
      <div>
        <h1 className="text-[28px] leading-tight font-semibold text-ink">opensoma</h1>
        <p className="mt-1 text-body text-ink-muted">{tr("Equipos de agentes que trabajan sobre una carpeta: armás el equipo, le das una orden y seguís la sesión.")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => pick(tr("Abrir proyecto"))}>{tr("Abrir carpeta…")}</Button>
        <Button variant="secondary" onClick={() => pick(tr("Carpeta para el proyecto nuevo (podés crearla desde el diálogo)"))}>
          {tr("Nuevo proyecto…")}
        </Button>
        {!studio?.movil?.qr ? null : phones.length ? (
          <StatusButton
            label={tr("Celular")}
            name={phones.length === 1 ? phones[0].nombre : tr("{n} vinculados", { n: phones.length })}
            tag={phoneTag(phone)}
            bad={!phoneOk}
            title={tr("Celulares vinculados a esta PC: {names}", {
              names: listText(phones.map((c) => c.nombre)),
            })}
            onClick={() => setDialog("phone")}
          />
        ) : (
          <Button variant="secondary" onClick={() => setDialog("phone")}>
            {tr("Vincular celular…")}
          </Button>
        )}
        {!studio?.repositorios ? null : shown ? (
          <StatusButton
            label={tr("Repositorio")}
            name={repos.length === 1 || publicRepo ? shown.name : tr("{n} conectados", { n: repos.length })}
            tag={VISIBILITY[shown.visibility]?.() ?? shown.visibility}
            bad={Boolean(publicRepo)}
            title={
              publicRepo
                ? tr("El repositorio de opensoma «{name}» quedó público: no se sube nada ahí hasta que vuelva a ser privado.", { name: publicRepo.name })
                : tr("Esta PC comparte el backlog, los sprints, las decisiones y la memoria por: {names}", { names: listText(repos.map((r) => r.name)) })
            }
            onClick={() => setDialog("repos")}
          />
        ) : (
          <Button variant="secondary" title={tr("Dónde va lo que opensoma comparte entre las PCs: el backlog, los sprints, las decisiones y la memoria")} onClick={() => setDialog("repos")}>
            {tr("Repositorio de opensoma…")}
          </Button>
        )}
        {studio?.tema ? (
          <Labeled label={tr("Tema")} title={tr("Tema del inicio de opensoma")}>
            <select
              className={selectClass}
              value={theme}
              onChange={(e) => {
                // opensoma lo guarda y lo aplica al momento (los colores salen del tema que informa la app)
                const next = e.target.value as Theme;
                setTheme(next);
                studio?.tema?.(next);
              }}
            >
              <option value="claro">{tr("Claro")}</option>
              <option value="oscuro">{tr("Oscuro")}</option>
              <option value="sistema">{tr("El de la PC")}</option>
            </select>
          </Labeled>
        ) : null}
        {studio?.idioma ? (
          <Labeled label={tr("Idioma")} title={tr("Idioma de opensoma")}>
            {/* El idioma de toda la app (el mismo que Configuración → Apariencia en el panel): opensoma recarga el inicio */}
            <select className={selectClass} defaultValue={studio.i18n?.preference ?? "sistema"} onChange={(e) => studio?.idioma?.(e.target.value)}>
              <option value="es">Español</option>
              <option value="en">English</option>
              <option value="sistema">{tr("El de la PC")}</option>
            </select>
          </Labeled>
        ) : null}
      </div>
      <PhoneDialog open={dialog === "phone"} onClose={() => setDialog(null)} state={phone} onState={setPhone} />
      <ReposDialog open={dialog === "repos"} onClose={() => setDialog(null)} repos={repos} onRepos={setRepos} />
    </header>
  );
}
