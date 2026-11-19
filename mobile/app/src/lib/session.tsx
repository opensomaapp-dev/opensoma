import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { type Link, type Links, loadLinks, saveLinks, secure, upgradeLink, withKeys } from './link';
import { request, unpair, setLinkUpgrader } from './api';

/** Proyecto que está mirando el celular. null = el que esté abierto en opensoma en ese momento. */
export type Project = { id: string; nombre: string };

type Session = {
  /** La PC que se está mirando. undefined = todavía leyendo los vínculos guardados. */
  link: Link | null | undefined;
  /** Todas las PCs vinculadas (cada una con su token: todas mandan avisos). */
  links: Link[];
  /** Suma (o renueva) una PC y pasa a mirarla. */
  setLink: (l: Link) => Promise<void>;
  /** Pasa a mirar otra PC ya vinculada. */
  switchPc: (pc: string) => Promise<void>;
  /** Desvincula una PC (por defecto, la que se mira) y pasa a otra de las vinculadas, si hay. */
  forget: (pc?: string) => Promise<void>;
  /** true = está en la pantalla de vincular para sumar otra PC (con alguna ya vinculada). */
  adding: boolean;
  setAdding: (v: boolean) => void;
  project: Project | null;
  setProject: (p: Project | null) => Promise<void>;
  api: <T>(metodo: 'GET' | 'POST' | 'DELETE', ruta: string, cuerpo?: unknown) => Promise<T>;
};

const Ctx = createContext<Session | null>(null);
/** Proyecto elegido en cada PC: { [pc]: Project }. Antes era uno solo, con la PC adentro. */
const PROJECT_KEY = 'opensoma.proyectos';
const OLD_PROJECT_KEY = 'opensoma.proyecto';

async function loadProjects(): Promise<Record<string, Project>> {
  try {
    const raw = await secure.get(PROJECT_KEY);
    if (raw) return JSON.parse(raw) as Record<string, Project>;
    const old = await secure.get(OLD_PROJECT_KEY);
    if (old) {
      const p = JSON.parse(old) as Project & { pc: string };
      await secure.del(OLD_PROJECT_KEY).catch(() => {});
      return p?.pc ? { [p.pc]: { id: p.id, nombre: p.nombre } } : {};
    }
  } catch {
    /* sin proyectos guardados */
  }
  return {};
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [links, setLinksState] = useState<Links | undefined>(undefined);
  const [projects, setProjects] = useState<Record<string, Project>>({});
  const [adding, setAdding] = useState(false);

  // Le pone claves a un vínculo (cifrado de punta a punta) y lo guarda. Primero se guardan las claves y después se
  // sube la pública: si la app se cierra en el medio, el celular igual puede cifrar cuando la PC lo pida.
  const upgrade = useCallback(async (old: Link): Promise<Link | null> => {
    const keyed = withKeys(old);
    const put = async (l: Link) => {
      const cur = await loadLinks();
      if (!cur.items.some((x) => x.pc === l.pc && x.token === l.token)) return false;
      const next = { ...cur, items: cur.items.map((x) => (x.pc === l.pc && x.token === l.token ? l : x)) };
      await saveLinks(next);
      setLinksState(next);
      return true;
    };
    if (keyed !== old && !(await put(keyed))) return null;
    const done = await upgradeLink(keyed);
    if (done !== keyed) await put(done);
    return done;
  }, []);

  useEffect(() => {
    (async () => {
      setProjects(await loadProjects());
      const loaded = await loadLinks();
      setLinksState(loaded);
      // Los vínculos de antes del cifrado reciben sus claves por detrás (la app no espera por esto)
      for (const l of loaded.items) if (!l.claves || !l.clavePc) void upgrade(l).catch(() => {});
    })();
  }, [upgrade]);

  useEffect(() => {
    setLinkUpgrader(upgrade);
    return () => setLinkUpgrader(null);
  }, [upgrade]);

  const link = links === undefined ? undefined : (links.items.find((l) => l.pc === links.activa) ?? links.items[0] ?? null);
  const project = link ? (projects[link.pc] ?? null) : null;

  const store = useCallback(async (next: Links) => {
    await saveLinks(next);
    setLinksState(next);
  }, []);

  const storeProjects = useCallback(async (next: Record<string, Project>) => {
    if (Object.keys(next).length) await secure.set(PROJECT_KEY, JSON.stringify(next));
    else await secure.del(PROJECT_KEY).catch(() => {});
    setProjects(next);
  }, []);

  const setLink = useCallback(
    async (l: Link) => {
      const items = links?.items ?? [];
      // Vincular de nuevo la misma PC reemplaza el token viejo (el puente ya le dio uno nuevo)
      const old = items.find((x) => x.pc === l.pc);
      if (old && old.token !== l.token) await unpair(old);
      await store({ items: [...items.filter((x) => x.pc !== l.pc), l], activa: l.pc });
      setAdding(false);
    },
    [links, store],
  );

  const switchPc = useCallback(
    async (pc: string) => {
      if (!links || !links.items.some((l) => l.pc === pc)) return;
      await store({ ...links, activa: pc });
    },
    [links, store],
  );

  const forget = useCallback(
    async (pc?: string) => {
      if (!links) return;
      const target = links.items.find((l) => l.pc === (pc ?? link?.pc));
      if (!target) return;
      await unpair(target);
      const items = links.items.filter((l) => l.pc !== target.pc);
      await store({ items, activa: links.activa === target.pc ? (items[0]?.pc ?? null) : links.activa });
      const { [target.pc]: _gone, ...rest } = projects;
      await storeProjects(rest);
    },
    [links, link, projects, store, storeProjects],
  );

  const setProject = useCallback(
    async (p: Project | null) => {
      if (!link) return;
      const { [link.pc]: _prev, ...rest } = projects;
      await storeProjects(p ? { ...rest, [link.pc]: p } : rest);
    },
    [link, projects, storeProjects],
  );

  const api = useCallback(
    <T,>(metodo: 'GET' | 'POST' | 'DELETE', ruta: string, cuerpo?: unknown) => {
      if (!link) return Promise.reject(new Error('Celular sin vincular'));
      // Otro proyecto que el abierto en la PC: opensoma lo atiende con su panel en segundo plano
      const r = project && !ruta.startsWith('/api/mobile/') ? `${ruta}${ruta.includes('?') ? '&' : '?'}proyecto=${encodeURIComponent(project.id)}` : ruta;
      return request<T>(link, metodo, r, cuerpo);
    },
    [link, project],
  );

  return (
    <Ctx.Provider value={{ link, links: links?.items ?? [], setLink, switchPc, forget, adding, setAdding, project, setProject, api }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession fuera de SessionProvider');
  return s;
}
