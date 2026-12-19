import { useCallback, useEffect, useMemo, useState } from "react";
import { tr } from "@/i18n/text";
import { Agents, useAgents } from "./Agents";
import { ByProject, DailyUse, ToolShare } from "./Charts";
import { Attention, Filters, Floors, Kpis, Plans, ToolDetail, ToolKpis } from "./Dashboard";
import { makeBoard, pathKey, readView, saveView, type View } from "./data";
import { Header } from "./Header";
import { OfficeMini } from "./OfficeMini";
import { Projects } from "./Projects";
import { ActivityMap, Calls, Composition, Efficiency, Performance, SessionsByState } from "./Stats";
import { Alert, AskProvider, SectionTitle, TipProvider, useAsk } from "./ui";
import { studio, type Overview, type Plans as PlansData, type Recent, type Tool } from "./studio";

/**
 * El inicio de opensoma: lo que se ve antes de abrir un proyecto. Arriba, abrir o crear uno y lo que es de la PC (el
 * celular, el repositorio de opensoma, el tema, el idioma); después el tablero de todos los proyectos (consumo de IA,
 * sesiones, lo que necesita a la persona), los proyectos y las herramientas de IA.
 */
function Screen() {
  const ask = useAsk();
  const [recents, setRecents] = useState<Recent[]>([]);
  const [overviews, setOverviews] = useState<Map<string, Overview> | null>(null);
  const [plans, setPlans] = useState<PlansData | null>(null);
  const [tools, setTools] = useState<Tool[]>([]);
  const [view, setViewState] = useState<View>(readView);
  const [version, setVersion] = useState("");
  // El aviso con el que opensoma vuelve al inicio (un proyecto que no abrió) y los de preparar una carpeta
  const [notice, setNotice] = useState(() => new URLSearchParams(location.search).get("aviso") ?? "");
  const agents = useAgents();

  const setView = useCallback((changes: Partial<View>) => {
    setViewState((v) => {
      const next = { ...v, ...changes };
      saveView(next);
      return next;
    });
  }, []);

  // El resumen de los proyectos se vuelve a pedir cada 15 s mientras alguna sesión trabaja (para seguir su avance) y
  // cada minuto si no. Con la ventana oculta no se pide: se reintenta al rato, y al volver, enseguida.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let alive = true;
    async function loadOverview() {
      clearTimeout(timer);
      let working = false;
      try {
        const list = (await studio?.proyectosResumen()) ?? [];
        if (!alive) return;
        setOverviews(new Map(list.filter((o) => !o.error).map((o) => [pathKey(o.path), o])));
        working = list.some((o) => (o.sessions?.active ?? 0) > 0);
      } catch {
        setOverviews((o) => o ?? new Map());
      }
      studio
        ?.planes?.()
        .then(setPlans)
        .catch(() => setPlans(null));
      const wait = working ? 15_000 : 60_000;
      const tick = () => {
        if (document.hidden) timer = setTimeout(tick, wait);
        else loadOverview();
      };
      timer = setTimeout(tick, wait);
    }
    studio?.recent().then(setRecents).then(loadOverview);
    studio?.herramientas().then(setTools);
    studio?.version().then(setVersion);
    const onVisible = () => {
      if (!document.hidden) loadOverview();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      clearTimeout(timer);
    };
  }, []);

  const toolsById = useMemo(() => Object.fromEntries(tools.map((t) => [t.id, t])), [tools]);
  const b = useMemo(() => makeBoard(recents, overviews, view, toolsById), [recents, overviews, view, toolsById]);

  /** Abre una carpeta; si todavía no tiene opensoma, ofrece prepararla. */
  const open = useCallback(
    async (dir: string) => {
      const info = await studio!.info(dir);
      if (!info.initialized) {
        const yes = await ask({
          title: tr("La carpeta todavía no tiene opensoma"),
          text: [dir, tr("¿La preparo? Crea .opensoma/ y la biblioteca vacía; no toca tus archivos.")].join("\n\n"),
          accept: tr("Preparar"),
        });
        if (!yes) return;
        setNotice(tr("Preparando la carpeta…"));
        const r = await studio!.init(dir);
        if (!r.ok)
          return setNotice(
            tr("No se pudo preparar la carpeta:\n{output}", {
              output: r.output,
            }),
          );
      }
      setNotice("");
      await studio!.open(dir);
    },
    [ask],
  );
  const forget = useCallback(async (dir: string) => setRecents((await studio?.forget(dir)) ?? []), []);

  return (
    <main className="mx-auto flex max-w-[1500px] flex-col gap-4 px-8 py-8">
      <Header onOpen={open} />
      {notice ? (
        <Alert kind="aviso" title={notice.split("\n")[0]}>
          {notice.split("\n").slice(1).join("\n")}
        </Alert>
      ) : null}
      <Filters b={b} setView={setView} />
      <Kpis b={b} />
      <Attention b={b} />
      <Floors recents={recents} />
      <Plans b={b} plans={plans} prefs={agents.prefs} />

      <SectionTitle title={tr("Por herramienta")} right={<span className="text-meta text-ink-faint">{tr("Tocá una para ver su consumo en tokens y créditos")}</span>} />
      <ToolKpis b={b} setView={setView} />
      <ToolDetail b={b} setView={setView} />

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <DailyUse b={b} setView={setView} />
        <div className="flex flex-col gap-4">
          <ToolShare b={b} setView={setView} />
          <ByProject b={b} />
        </div>
      </div>
      <Efficiency b={b} />
      <div className="grid gap-4 xl:grid-cols-3">
        <Performance b={b} />
        <Composition b={b} />
        <SessionsByState b={b} />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Calls b={b} />
        <ActivityMap b={b} />
      </div>

      <Projects b={b} onOpen={open} onForget={forget} />
      <Agents tools={tools} agents={agents} />
      <footer className="pt-6 text-center text-meta text-ink-faint">{version ? `opensoma ${version}` : ""}</footer>
      <OfficeMini b={b} />
    </main>
  );
}

export function Home() {
  return (
    <TipProvider>
      <AskProvider>
        <Screen />
      </AskProvider>
    </TipProvider>
  );
}
