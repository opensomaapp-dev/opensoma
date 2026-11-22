"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { call as boardCall } from "@/components/floors/SharedBoard";
import { announceFloorNews } from "@/lib/floor-news";
import { Shirt, ArrowLeftRight, Building2, Eye, ExternalLink, Info, NotebookText, Play, Plus, Radio, RotateCcw, StickyNote, Trophy, Users, Video } from "lucide-react";
import { studioPisos } from "@/lib/studio";
import { leerPiso, type PisoElegido } from "@/lib/floors";
import { DialogTitle } from "@/components/ui/dialog";
import { Pager, usePaged } from "@/components/ui/pager";
import { Cargando } from "./Loading";
import { cn } from "@/lib/utils";
import { OfficeCanvas } from "./OfficeCanvas";
import { BuildingScene } from "./BuildingScene";
import { TableroTareas } from "./TaskBoard";
import { FichaAgente, toolOf } from "./AgentCard";
import { ChatAgente } from "./AgentChat";
import { PanelObservabilidad } from "./ObservabilityPanel";
import { BarraComoSeguir, ComoSeguir, Informe, needsYou } from "./NextSteps";
import { NuevaSesion } from "./NewSession";
import { Consola } from "./Console";
import { Terminal } from "./Terminal";
import { FinNivel } from "./LevelComplete";
import { Verificacion } from "./Verification";
import { HOLO, HOLO_BOX, HoloDialog, HoloFrame } from "./holo";
import { IncomingCall } from "./IncomingCall";
import { StartCall, type CallTarget } from "./StartCall";
import { useMeetCall } from "@/components/meet/MeetProvider";
import { PedirAOficina } from "./OfficeAsk";
import { CallChat } from "./CallChat";
import { StopButton } from "@/components/runs/RunLive";
import { demoStats, statsFromObservability } from "@/lib/office/stats";
import { demoCards } from "@/lib/office/demo";
import type { BuildingFront, BuildingOffice } from "@/lib/office/building";
import { useProjectBuilding } from "@/lib/hooks/use-project-building";
import { floorHue, floorLabel, rememberFloorColors, rememberFloorTeams, teamTitle, vosOf } from "@/lib/floor-names";
import { useOfficeLooks } from "@/lib/hooks/office-style";
import { LookEditor } from "./LookEditor";
import type { Look } from "@/lib/office/people";
import { listInstalledTeams } from "@/lib/api/teams";
import { startRun } from "@/lib/api/runs";
import { projectTaskOrder } from "@/lib/project-task-order";
import { useOffice, type OfficeSource } from "@/lib/hooks/use-office";
import { useAutoOpen } from "@/lib/hooks/office-preferences";
import type { RunCards } from "@/lib/fs/cards-fs";
import { boardCounts, chatDoing, closeCall, knockBusy, sayInCall, setCards, setChatting, type Hit, type OfficeWorld, type Tone, setVisit, codeMap } from "@/lib/office/engine";
import type { OfficeRequest } from "@/lib/fs/shared-board-fs";
import { focusOn } from "@/lib/office/camera";
import { tr, intlLocale } from "@/i18n/text";

export type RunItem = { id: string; order: string; status: string; createdAt: string; working?: boolean };

const newestFirst = (items: RunItem[] | undefined) => [...(items ?? [])].filter((r) => r.status).sort((a, b) => b.createdAt.localeCompare(a.createdAt));

/** Las sesiones del proyecto (la misma lista que la pantalla Sesiones), las más nuevas primero. */
export async function fetchRuns(): Promise<RunItem[]> {
  const res = await fetch("/api/runs", { cache: "no-store" });
  if (!res.ok) throw new Error(tr("No se pudieron leer las sesiones"));
  return newestFirst(((await res.json()) as { items?: RunItem[] }).items);
}

/** Las sesiones de otra PC de la cuenta (un «piso»), leídas por opensoma. */
const fetchRunsOf = async (piso: PisoElegido) => newestFirst((await leerPiso<{ items?: RunItem[] }>(piso, "/api/runs")).items);

const STATUS: Record<string, string> = {
  starting: tr("Arrancando"),
  running: tr("Trabajando"),
  waiting_approval: tr("Espera tu aprobación"),
  done: tr("Terminada"),
  failed: tr("Se frenó"),
  stopped: tr("Detenida"),
  blocked: tr("Trabada"),
};


const TONE_CLASS: Record<Tone, string> = { info: "bg-ink-faint", ok: "bg-ok", warn: "bg-warn", bad: "bg-danger" };

const title = (order: string) => order.split("\n")[0].slice(0, 90) || tr("Sesión");

/**
 * La Oficina: el equipo de una sesión trabajando como en una oficina, parte del panel
 * (`components/office/`, con el juego en `lib/office/`): lee las sesiones y, para lo que cambia algo, usa los
 * mismos componentes y la misma API que Sesiones.
 */
/** Lo que dice la pantalla de carga mientras se aplica lo que elegiste en «Cómo seguir». */
const APPLY_TIPS = [tr("Avisándole al equipo…"), tr("Guardando tu decisión…"), tr("El equipo retoma su trabajo…"), tr("Actualizando la oficina…")];

/** Quién sos en la demo de la llamada (la ventanita necesita saber qué mensajes son tuyos). */
const DEMO_ME = "demo-esta-oficina";
/** Las oficinas a las que se puede llamar en la demo (las mismas que aparecen en sus llamadas). */
const DEMO_CALL_TARGETS: CallTarget[] = [
  { name: "Frontend", label: "Frontend", hue: 0 },
  { name: "Diseño", label: "Diseño", hue: 300 },
  { name: "QA", label: "QA", hue: 150 },
];
/** La llamada de la demo como un pedido del tablero, para la ventanita. */
function demoCall(v: NonNullable<OfficeWorld["visit"]>): OfficeRequest {
  const mine = { account: null, floor: DEMO_ME };
  const other = { account: null, floor: v.from };
  return {
    id: v.key,
    text: v.askFull || v.asks || "",
    from: v.dir === "out" ? mine : other,
    to: v.dir === "out" ? v.from : DEMO_ME,
    run: null,
    question: null,
    task: null,
    role: null,
    status: "open",
    waitingFor: null,
    hold: null,
    answer: null,
    messages: (v.chat ?? []).map((m) => ({ text: m.text, by: m.mine ? mine : other, at: null })),
    createdAt: null,
    updatedAt: null,
  };
}

export function OficinaPage({ initialRun, initialPiso = null }: { initialRun: string | null; initialPiso?: PisoElegido | null }) {
  // El piso: esta PC (null) u otra de la misma cuenta de opensoma, cuyas sesiones se miran sin cambiar nada (opensoma
  // las lee por el puente). En otra PC no hay «Cómo seguir», chat, consola ni nueva sesión: como en la demo, la
  // Oficina muestra lo que sabe
  const [piso, setPiso] = useState<PisoElegido | null>(initialPiso);
  const pisosApi = studioPisos();
  const pisosQ = useQuery({ queryKey: ["oficina", "pisos"], queryFn: () => pisosApi!.lista(), enabled: Boolean(pisosApi), refetchInterval: 30_000 });
  const pisos = pisosQ.data?.pisos ?? [];
  const pisoActual = piso ? (pisos.find((p) => p.id === piso.pc) ?? null) : null;
  const proyectosQ = useQuery({
    queryKey: ["oficina", "piso-proyectos", piso?.pc ?? null],
    queryFn: () => leerPiso<{ items?: { id: string; nombre: string; abierto: boolean }[] }>({ pc: piso!.pc, proyecto: null }, "/api/mobile/projects"),
    enabled: Boolean(piso),
    refetchInterval: 60_000,
  });
  const runsQ = useQuery({
    queryKey: ["oficina", "runs", piso?.pc ?? null, piso?.proyecto ?? null],
    queryFn: () => (piso ? fetchRunsOf(piso) : fetchRuns()),
    refetchInterval: piso ? 10_000 : 5000,
  });
  const runs = runsQ.data ?? [];
  const [picked, setPicked] = useState<string | null>(initialRun);
  const [mode, setMode] = useState<"vivo" | "repetir" | "demo">("vivo");
  const [speed, setSpeed] = useState(1);
  // La demo con un equipo grande (unos 50 agentes): para ver la cámara que se mueve y el minimapa
  const [big, setBig] = useState(false);
  // La demo de varias oficinas: el edificio (un piso por oficina) y, al tocar un piso, esa oficina
  const [tower, setTower] = useState(false);
  const [floorOpen, setFloorOpen] = useState<number | null>(null);
  const [round, setRound] = useState(0);
  const [hit, setHit] = useState<Hit | null>(null);
  const [autoOpen, setAutoOpen] = useAutoOpen();

  // FA · Al entrar, la oficina se pone sola en el estado de la sesión: la que está trabajando; si no, la última (frenada,
  // esperándote o terminada, con su «Resultado»). La pantalla de «Nueva sesión» aparece sola solo si el proyecto no
  // tiene ninguna sesión; si no, cuando la pedís (＋ Nueva sesión). Antes aparecía también cuando la última había
  // terminado, y eso tapaba el final de la que estabas mirando: al terminar, la oficina pasaba a «Nueva sesión» sin el
  // festejo ni la pantalla de fin de nivel. Elegir otra sesión en el selector, o la demo, manda sobre eso.
  const working = runs.find((r) => r.working);
  const latest = runs[0];
  const runId = picked ?? working?.id ?? latest?.id ?? null;
  const noRuns = runsQ.isSuccess && !runs.length;
  const [screen, setScreen] = useState<"auto" | "nueva" | "juego">("auto");
  const autoNew = noRuns && mode !== "demo" && !piso;
  const showNew = screen === "nueva" || (screen === "auto" && autoNew);
  const effective = noRuns && mode !== "demo" ? "vivo" : mode;
  // En el edificio no hay una oficina abierta: no corre ninguna sesión de muestra por detrás
  const inTower = effective === "demo" && tower && floorOpen === null && !showNew;

  // El edificio de verdad: si este proyecto está en dos o más PCs, la Oficina arranca en el edificio (un ala por PC)
  // y desde ahí se entra a cada oficina. Con un enlace a una sesión o a otra PC, se va derecho a esa oficina.
  const project = useProjectBuilding();
  // El equipo por defecto de cada PC, para nombrarlas (`floorLabel`): en el selector de piso y en los pedidos
  rememberFloorTeams([...project.summary.withProject, ...project.summary.others].map((r) => ({ name: r.pc === null ? project.myFloor : r.name, team: r.team })));
  // Y su color (el traje de su Vos, su cartel): entre las PCs que tienen este proyecto. Esta PC va con su nombre de red
  const myFloor = project.myFloor;
  rememberFloorColors(project.levels.map((l) => (l.mine ? (myFloor ?? l.name) : l.name)), myFloor);
  const [inBuilding, setInBuilding] = useState(!initialRun && !initialPiso);
  const [frontOpen, setFrontOpen] = useState<string | null>(null);
  const realLevels = useMemo(() => {
    const mine = project.levels.filter((l) => l.mine);
    // Siempre en el mismo lugar: esta PC primero y las demás por nombre (no por quién trabaja ahora)
    const rest = project.levels.filter((l) => !l.mine).sort((a, b) => a.name.localeCompare(b.name));
    return [...mine, ...rest];
  }, [project.levels]);
  const multi = realLevels.length >= 2;
  // (también si esta PC todavía no tiene sesiones: el edificio va antes que «Nueva sesión», salvo que la hayan pedido)
  const inReal = multi && inBuilding && mode !== "demo" && screen !== "nueva";
  const realOffices = useMemo<BuildingOffice[]>(
    () =>
      realLevels.map((l) => ({
        key: l.key,
        name: l.name,
        // El cartel de su Vos: su equipo por defecto («Backend Java»), que dice qué hace; sin equipo, el nombre de su PC
        person: l.team ? teamTitle(l.team) : l.name,
        hue: floorHue(l.mine ? (myFloor ?? l.name) : l.name),
        mine: l.mine,
        offline: l.state === "offline",
        team: {
          roles: l.robots.map((r) => ({ id: r.role, tool: r.tool })),
          working: l.robots.filter((r) => r.active).map((r) => r.role),
          title: l.session?.title ?? null,
          status: l.session?.status ?? null,
          waiting: l.state === "waiting",
          tasksDone: l.session?.tasksDone ?? 0,
          tasksTotal: l.session?.tasksTotal ?? 0,
          front: l.projectTask,
        },
      })),
    [realLevels, myFloor],
  );
  // Los frentes del tablero del proyecto, para la planta baja: primero los que se pueden empezar
  const fronts = useMemo<BuildingFront[]>(() => {
    const rank = { ready: 0, doing: 1, blocked: 2, done: 3 } as const;
    return project.tasks
      .map((t) => {
        const waitingFor = t.waitingFor ?? [];
        const state: BuildingFront["state"] = t.status === "done" ? "done" : t.status === "doing" ? "doing" : waitingFor.length ? "blocked" : "ready";
        return { id: t.id, title: t.title, state, office: t.claim?.floor ?? t.assignedTo ?? null, waitingFor, deliverables: t.deliverables ?? null, order: t.order ?? 0 };
      })
      .sort((a, b) => rank[a.state] - rank[b.state] || a.order - b.order)
      .map((f): BuildingFront => ({ id: f.id, title: f.title, state: f.state, office: f.office, waitingFor: f.waitingFor, deliverables: f.deliverables }));
  }, [project.tasks]);
  const frontTask = frontOpen ? (project.tasks.find((t) => t.id === frontOpen) ?? null) : null;
  // A quién se puede llamar: las otras oficinas del proyecto (en la demo, las de la demo)
  const callTargets = useMemo<CallTarget[]>(
    () =>
      effective === "demo"
        ? DEMO_CALL_TARGETS
        : realOffices.filter((o) => !o.mine).map((o) => ({ name: o.name, label: floorLabel(o.name), hue: o.hue ?? null, offline: o.offline, pc: o.key })),
    [effective, realOffices],
  );
  // Lanzar una sesión desde un cubo: la persona de esta PC baja a buscarlo y lo sube a su piso (el «mandado» del
  // edificio); la sesión se lanza en el momento, y cuando llegó con el cubo se entra a su oficina con esa sesión
  const teamsQ = useQuery({ queryKey: ["installed-teams"], queryFn: listInstalledTeams, enabled: Boolean(frontOpen), staleTime: 10_000 });
  const frontTeams = (teamsQ.data?.items ?? []).filter((t) => !t.error);
  const [frontTeam, setFrontTeam] = useState(""); // "" = el por defecto
  const [errand, setErrand] = useState<{ front: string; office: number } | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  // Lo que falta para entrar: la sesión lanzada y que haya llegado con el cubo
  const pending = useRef<{ run: string | null; arrived: boolean }>({ run: null, arrived: false });
  const enterLaunched = () => {
    const l = pending.current;
    if (!l.run || !l.arrived) return;
    const run = l.run;
    pending.current.run = null;
    pending.current.arrived = false;
    setErrand(null);
    setPiso(null);
    setPicked(run);
    setMode("vivo");
    setScreen("juego");
    setInBuilding(false);
    setRound((r) => r + 1);
    void runsQ.refetch();
  };
  const onErrandDone = () => {
    pending.current.arrived = true;
    enterLaunched();
  };
  const launchFront = (task: (typeof project.tasks)[number]) => {
    const mineAt = realOffices.findIndex((o) => o.mine);
    setFrontOpen(null);
    setLaunchError(null);
    // (sin la oficina de esta PC en el edificio no hay a quién mandar: se entra apenas arranca)
    pending.current.run = null;
    pending.current.arrived = mineAt < 0;
    if (mineAt >= 0) setErrand({ front: task.id, office: mineAt });
    startRun(projectTaskOrder(task, project.tasks), null, frontTeam || null, null, task.id)
      .then(({ id }) => {
        pending.current.run = id;
        enterLaunched();
      })
      .catch((e: unknown) => {
        pending.current.run = null;
    pending.current.arrived = false;
        setErrand(null);
        setLaunchError(e instanceof Error ? e.message : String(e));
      });
  };
  const launchOpenFront = () => {
    if (frontTask) launchFront(frontTask);
  };
  // (en orden al azar: en qué piso cae cada oficina cambia cada vez; la de Ana hace de «esta PC», la iluminada)
  const [demoOffices] = useState<BuildingOffice[]>(() => {
    const list: BuildingOffice[] = [
      { key: "a", name: tr("Oficina de Ana"), person: "Ana", mine: true },
      { key: "b", name: tr("Oficina de Bruno"), person: "Bruno" },
      { key: "c", name: tr("Oficina de Carla"), person: "Carla" },
      { key: "d", name: tr("Oficina de Dana"), person: "Dana" },
      { key: "e", name: tr("Oficina de Emilio"), person: "Emilio" },
      { key: "f", name: tr("Oficina de Fede"), person: "Fede" },
      { key: "g", name: tr("Oficina de Gina"), person: "Gina" },
      { key: "h", name: tr("Oficina de Hugo"), person: "Hugo" },
      { key: "i", name: tr("Oficina de Inés"), person: "Inés" },
    ];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  });
  const source: OfficeSource | null = showNew || inTower || inReal
    ? null
    : effective === "demo"
      ? { kind: "demo", speed, big }
      : runId
        ? effective === "vivo"
          ? { kind: "vivo", runId }
          : { kind: "repetir", runId, speed }
        : null;
  // `round` vuelve a empezar la repetición (cambia la clave de la fuente)
  const office = useOffice(source ? { ...source, round } : null, effective === "demo" ? null : piso);
  const world = office.world;
  const selectedActor = hit?.kind === "actor" ? (world?.actors.find((a) => a.key === hit.key) ?? null) : null;
  // La sesión de esta PC (en otra PC o en la demo no hay pantalla de la sesión, ni nada que cambie algo)
  const localRun = effective !== "demo" && !piso && runId ? runId : null;
  const sessionHref = localRun ? `/sessions/${localRun}` : null;
  // Las cartas de cada rol (las mismas de su ficha): el juego las usa para reconocer cuándo un agente usa un poder o
  // un objeto y mostrar esa carta sobre su robot
  const cardsQ = useQuery({
    queryKey: ["oficina", "cartas", localRun],
    queryFn: async (): Promise<RunCards> => {
      const res = await fetch(`/api/runs/${encodeURIComponent(localRun!)}/cards`, { cache: "no-store" });
      if (!res.ok) throw new Error("cartas");
      return res.json();
    },
    enabled: Boolean(localRun),
    staleTime: 60_000,
  });
  const deckWorld = office.world;
  // En la demo los mazos son inventados (`demoCards`), con los roles que haya en esa oficina
  const demoRoles = effective === "demo" && deckWorld ? deckWorld.actors.filter((a) => a.key === a.role).map((a) => `${a.role}:${a.tool ?? ""}`).join("|") : "";
  const demoDecks = useMemo(() => (demoRoles ? demoCards(demoRoles.split("|").map((r) => ({ id: r.split(":")[0], tool: r.split(":")[1] || null }))) : null), [demoRoles]);
  useEffect(() => {
    if (!deckWorld) return;
    const roles = demoDecks ?? cardsQ.data?.roles;
    setCards(deckWorld, roles ? Object.fromEntries(Object.entries(roles).map(([id, r]) => [id, { skills: r.skills.map((s) => ({ id: s.id, name: s.name })), mcp: r.mcp.map((m) => ({ id: m.id, name: m.title })) }])) : null);
  }, [deckWorld, cardsQ.data, demoDecks]);

  // Meet: la llamada con otra oficina vive arriba de todas las pantallas (`MeetProvider`); acá se le presta el juego,
  // para que se vea en la sala de reuniones (la pantalla, Vos que va a sentarse)
  const meet = useMeetCall();
  const bindWorld = meet?.bindWorld;
  const meetWorld = effective === "demo" || piso ? null : world;
  useEffect(() => {
    bindWorld?.(meetWorld);
    return () => bindWorld?.(null);
  }, [bindWorld, meetWorld]);
  // La videollamada con otra oficina (`setVisit`): mientras otra oficina te pide algo (o vos le pediste algo a otra) y
  // sigue abierto, en la sala de reuniones se ve la llamada por la pantalla, y la charla está en la ventanita
  // (`CallChat`). La que te piden va antes que la que esperás. Al responderse, se dicen la respuesta y se corta
  const callReq = effective === "demo" || piso
    ? null
    : // (solo los pedidos que esperan la consulta de una sesión: las llamadas entre personas van por Meet, la línea directa)
      ((project.board?.requests ?? []).find((r) => r.status === "open" && (r.run || r.question) && r.from.floor !== myFloor && (!r.to || r.to === myFloor)) ??
      (project.board?.requests ?? []).find((r) => r.status === "open" && (r.run || r.question) && r.from.floor === myFloor && r.to) ??
      null);
  const callKey = callReq?.id ?? "";
  const callDir: "in" | "out" = callReq && callReq.from.floor === myFloor ? "out" : "in";
  const callWith = callReq ? (callDir === "in" ? callReq.from.floor : callReq.to) ?? "" : "";
  const callLast = callReq?.messages?.at(-1) ?? null;
  const callLastText = callLast?.text ?? "";
  // (el pedido de la llamada: al responderse, su respuesta es lo que se dicen al cortar)
  const calling = useRef("");
  const requests = project.board?.requests;
  useEffect(() => {
    if (!world) return;
    // (en la demo, la llamada viene en la demo misma: sus eventos `office_visit`)
    if (effective === "demo" || piso) return;
    if (callKey && callReq) {
      calling.current = callKey;
      setVisit(world, {
        key: callKey,
        from: floorLabel(callWith),
        hue: floorHue(callWith),
        text: callReq.text,
        // (en la llamada que hacés vos, en la pantalla se ve a la otra oficina, de la que no se sabe la ropa)
        look: callDir === "in" ? (callReq.look ?? null) : null,
        dir: callDir,
        // (la que hacés vos suena hasta que la otra oficina atiende de verdad)
        wait: callDir === "out",
        roles: callDir === "out" && callReq.role ? [callReq.role] : undefined,
        last: callLast ? { text: callLast.text, mine: callLast.by.floor === myFloor, busy: callLast.busy === true, accepted: callLast.accepted === true, ended: callLast.ended === true } : null,
      });
    } else {
      const answered = (requests ?? []).find((r) => r.id === calling.current);
      const was = calling.current;
      calling.current = "";
      // Se cortó con el botón (o el pedido se retiró): se despiden. Si fue una respuesta de verdad, se la dicen
      if (was && (!answered || answered.answer?.hungUp)) closeCall(world, answered?.answer?.by.floor === myFloor);
      else setVisit(world, null, answered?.answer?.text ?? null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, effective, piso, callKey, callWith, callLastText]);
  // La ventanita de la llamada: se minimiza (queda la pastilla) y vuelve a abrirse sola con una llamada nueva
  // La pantallita de inicio de una videollamada (el botón «Videollamada»)
  const [calling2, setCalling2] = useState(false);
  const [callHidden, setCallHidden] = useState("");
  const queryClient = useQueryClient();
  // Mientras hay una llamada (sonando, marcando o en curso) el tablero se lee seguido y sin usar lo que se recordaba:
  // es lo que trae lo que escribe la otra oficina si su aviso no llegó. Fuera de una llamada alcanza con el aviso
  const callLive = Boolean(callKey) || calling2;
  useEffect(() => {
    if (!callLive || effective === "demo" || piso) return;
    let busy = false;
    const id = window.setInterval(() => {
      if (busy || document.hidden) return;
      busy = true;
      void boardCall(undefined, true)
        .then((b) => queryClient.setQueryData(["pisos", "tablero"], b))
        .catch(() => {})
        .finally(() => (busy = false));
    }, 4000);
    return () => window.clearInterval(id);
  }, [callLive, effective, piso, queryClient]);
  // (en la demo, lo que escribís en la ventanita cambia el juego: se vuelve a dibujar)
  const [, setDemoTyped] = useState(0);

  // Observabilidad de la sesión para las pantallas de la pared (la misma lectura que la pantalla de la sesión, cada
  // 15 s); en la demo, números inventados a partir de lo que pasa en la oficina
  const obsQ = useQuery({
    queryKey: ["oficina", "observabilidad", runId, piso?.pc ?? null, piso?.proyecto ?? null],
    queryFn: async () => {
      // De otra PC, por páginas (como el celular): las pantallas usan los totales
      if (piso) return leerPiso(piso, `/api/observability?sesiones=${encodeURIComponent(runId!)}&pagina=1`);
      const res = await fetch(`/api/observability?sesiones=${encodeURIComponent(runId!)}`, { cache: "no-store" });
      if (!res.ok) throw new Error(tr("No se pudo leer el consumo"));
      return res.json();
    },
    enabled: effective !== "demo" && Boolean(runId),
    refetchInterval: 15_000,
  });
  const stats = !world ? null : effective === "demo" ? demoStats(world) : obsQ.data ? statsFromObservability(obsQ.data) : null;

  // Lo que se abre encima del juego: el detalle de lo que tocaste (o de la sesión) y el diario. Lo tocado se borra
  // recién cuando la ventana terminó de cerrarse, así no cambia de contenido mientras se va.
  const [detail, setDetail] = useState(false);
  // La tarea que se abre directo en el pizarrón (desde la ficha de un agente)
  const [focusTask, setFocusTask] = useState<string | null>(null);
  // El agente con el que se chatea (el chat va al costado de la escena)
  // Los chats abiertos, uno por agente: el desplegado va al costado de la escena; los demás, minimizados abajo
  const [chats, setChats] = useState<{ role: string; minimized: boolean }[]>([]);
  /** Abre (o despliega) el chat con un agente y minimiza el que estaba desplegado. */
  const openChat = (role: string) =>
    setChats((list) => {
      const others = list.filter((c) => c.role !== role).map((c) => ({ ...c, minimized: true }));
      return [{ role, minimized: false }, ...others];
    });
  const openTask = (id: string) => {
    setFocusTask(id);
    setHit({ kind: "board" });
    setDetail(true);
  };
  const [diary, setDiary] = useState(false);
  // Pedirle algo a otra oficina (a la que estás mirando, o a la que elijas)
  const [asking, setAsking] = useState(false);

  // FR · «Cómo seguir» (aprobar, responder, destrabar, retomar) y el informe final (la mesa)
  const [help, setHelp] = useState(false);
  const [consola, setConsola] = useState(true);
  const [report, setReport] = useState(false);
  const realRun = localRun;
  // Ya respondiste o aprobaste y la sesión siguió: «Cómo seguir» se cierra sola (no queda abierta sin nada que hacer)
  const need = world && realRun ? (needsYou(world)?.text ?? "") : "";
  const [lastNeed, setLastNeed] = useState(need);
  // Elegiste algo en «Cómo seguir» (aprobar, pedir cambios, retomar, saltear…): la ventana se cierra y el juego se ve
  // borroso con la pantalla de carga hasta que **cambia lo que la sesión espera** (arrancó, pasó a otra aprobación…).
  // No alcanza con que llegue un evento: «retomó la sesión» se anota al instante y el equipo arranca unos segundos
  // después; en ese rato volvía la barra «La sesión está detenida» y se podía retomar dos veces
  const [applying, setApplying] = useState<{ need: string; version: number } | null>(null);
  if (need !== lastNeed) {
    setLastNeed(need);
    if (lastNeed && !need && help) setHelp(false);
  }
  // (`world.version` sube solo con cada evento de la sesión; `office.version`, con cada lectura aunque no traiga nada)
  const events = world?.version ?? 0;
  if (applying && need !== applying.need) setApplying(null);
  // Por las dudas (no arrancó, o quedó esperando lo mismo): a los 40 s se saca igual
  useEffect(() => {
    if (applying === null) return;
    const id = setTimeout(() => setApplying(null), 40_000);
    return () => clearTimeout(id);
  }, [applying]);
  // La pantalla de fin de nivel: aparece sola cuando la sesión que estás mirando termina bien (en vivo, al repetirla o
  // en la demo); una que ya había terminado al abrirla no la muestra, pero queda el botón «Resultado» arriba
  const [level, setLevel] = useState(false);
  const statusKey = world ? `${world.runId}:${world.status}` : "";
  const [lastStatus, setLastStatus] = useState(statusKey);
  if (statusKey !== lastStatus) {
    setLastStatus(statusKey);
    const sameRun = world && lastStatus.startsWith(`${world.runId}:`);
    if (world?.status === "done" && sameRun) setLevel(true);
  }
  // Las terminales holográficas abiertas (una por robot, hasta 3: la cuarta cierra la más vieja)
  const stage = useRef<HTMLDivElement>(null);
  const [terms, setTerms] = useState<string[]>([]);
  const toggleTerm = (key: string) => setTerms((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key].slice(-3)));
  /**
   * Ir a un robot (desde la ficha o el pizarrón): se cierra la ventana, la cámara va a él y lo sigue (si el equipo es
   * grande; si no, ya se ve) y se abre su terminal.
   */
  const locate = (key: string) => {
    if (!world) return;
    setDetail(false);
    focusOn(world, key);
    setTerms((list) => (list.includes(key) ? list : [...list, key].slice(-3)));
  };
  /** El robot de un rol para una tarea: el que trabaja en ella, si no el principal del rol. */
  const locateRole = (role: string, task: string) => {
    const a = world?.actors.find((x) => x.role === role && x.task === task && !x.away) ?? world?.actors.find((x) => x.role === role && !x.away);
    if (a) locate(a.key);
  };
  /** Lo que se tocó en la escena: un robot abre su terminal; la mesa con el informe, Vos o tu puerta → sus ventanas. */
  const pick = (h: Hit | null) => {
    // El puesto de un agente: su consola (tocándolo de nuevo se cierra). El agente mismo abre su ficha (más abajo)
    if (h?.kind === "desk") return toggleTerm(h.key);
    if (h?.kind === "table" && world?.table.report && realRun) return setReport(true);
    if ((h?.kind === "boss" || h?.kind === "door") && world && realRun && (world.gate || world.questions > 0)) return setHelp(true);
    if (h?.kind === "table" || h?.kind === "boss") return;
    setHit(h);
    setDetail(h !== null);
  };
  const close = () => {
    setDetail(false);
    setDiary(false);
    setHit(null);
    // El chat y las terminales son de esta sesión: al cambiar de sesión o de modo, se cierran
    setChats([]);
    setTerms([]);
    setLevel(false);
  };
  const tool = "inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-meta";
  // El estilo de la oficina (la de siempre o la clara, con personas) y cómo vistió la persona a cada agente
  const dressed = useOfficeLooks(effective !== "demo" && !piso);
  const [dressing, setDressing] = useState(false);
  // En la demo no hay proyecto donde guardar: lo que se elige queda para esta vista
  const [demoLooks, setDemoLooks] = useState<Record<string, Partial<Look>>>({});
  const looks = effective === "demo" ? demoLooks : dressed.looks;
  const teamRoles = world ? [...new Set(world.actors.map((a) => a.role))] : [];

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Una sola barra arriba: el resto de la pantalla es la oficina */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-2">
        <h1 className="flex items-center gap-1.5 text-ui font-semibold text-ink" title={tr("Tu equipo de agentes trabajando como en una oficina. Tocá un agente (su ficha), su puesto (su consola), la puerta, el pizarrón o una pantalla.")}>
          <Building2 size={16} className="text-accent" aria-hidden /> {tr("Oficina")}
        </h1>
        {/* Con el proyecto en varias PCs: volver al edificio (todas las oficinas a la vez) */}
        {multi && !inBuilding && mode !== "demo" && (
          <button
            type="button"
            onClick={() => {
              setInBuilding(true);
              setScreen("juego");
              close();
            }}
            title={tr("Ver todas las oficinas del proyecto")}
            className={cn(tool, "border border-line bg-panel text-ink hover:bg-surface-hover")}
          >
            <Building2 size={13} aria-hidden /> {tr("Edificio")}
          </button>
        )}
        {/* Los pisos: esta PC y las otras de tu cuenta de opensoma (solo con opensoma y con la cuenta iniciada) */}
        {pisos.length > 0 && (
          <select
            value={piso?.pc ?? ""}
            onChange={(e) => {
              setPiso(e.target.value ? { pc: e.target.value, proyecto: null } : null);
              setPicked(null);
              setScreen("juego");
              if (mode === "demo") setMode("vivo");
              close();
            }}
            aria-label={tr("Piso")}
            title={tr("Mirá las sesiones de otra PC de tu cuenta de opensoma (solo mirar)")}
            className="h-8 max-w-[220px] rounded border border-line bg-panel px-2 text-ui text-ink"
          >
            <option value="">{tr("Piso: esta PC")}</option>
            {pisos.map((p) => (
              <option key={p.id} value={p.id}>
                {tr("Piso:")} {floorLabel(p.nombre)}
                {p.enLinea ? "" : " " + tr("(sin conexión)")}
              </option>
            ))}
          </select>
        )}
        {piso && (proyectosQ.data?.items?.length ?? 0) > 1 && (
          <select
            value={piso.proyecto ?? ""}
            onChange={(e) => {
              setPiso({ pc: piso.pc, proyecto: e.target.value || null });
              setPicked(null);
              close();
            }}
            aria-label={tr("Proyecto de la otra PC")}
            className="h-8 max-w-[220px] rounded border border-line bg-panel px-2 text-ui text-ink"
          >
            <option value="">{tr("El que tiene abierto")}</option>
            {(proyectosQ.data?.items ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        )}
        {piso && (
          <span className="inline-flex h-7 items-center gap-1 rounded-full border border-line bg-surface px-2.5 text-meta text-ink-muted" title={tr("Las sesiones de otra PC se miran: aprobar, responder o chatear, desde esa PC o el celular")}>
            <Eye size={12} aria-hidden /> {tr("Solo mirar")}{pisoActual ? ` · ${pisoActual.nombre}` : ""}
          </span>
        )}
        {!piso ? (
          <button
            type="button"
            onClick={() => setCalling2(true)}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-[#2fa36b] bg-[rgba(47,163,107,0.12)] px-2.5 text-meta font-medium text-ink hover:brightness-110"
            title={tr("Llamar al Vos de otra oficina: elegís a quién y, cuando atiende, le escribís")}
          >
            <Video size={12} aria-hidden /> {tr("Videollamada")}
          </button>
        ) : null}
        {mode !== "demo" ? (
          <button
            type="button"
            onClick={() => setAsking(true)}
            className="inline-flex h-7 items-center gap-1 rounded-full border border-line bg-surface px-2.5 text-meta text-ink-muted hover:text-ink"
            title={tr("Lo que tu equipo necesita de otra oficina para seguir. Si todavía no está, espera al frente que lo entrega y llega solo.")}
          >
            <ArrowLeftRight size={12} aria-hidden /> {pisoActual ? tr("Pedirle algo a esta oficina") : tr("Pedidos entre oficinas")}
          </button>
        ) : null}
        {!noRuns && (
          <select
            value={showNew ? "__nueva" : (runId ?? "")}
            onChange={(e) => {
              if (e.target.value === "__nueva") setScreen("nueva");
              else {
                setPicked(e.target.value);
                setScreen("juego");
              }
              close();
            }}
            aria-label={tr("Sesión")}
            className="h-8 min-w-0 max-w-[360px] flex-1 rounded border border-line bg-panel px-2 text-ui text-ink"
          >
            {!piso && <option value="__nueva">{tr("＋ Nueva sesión")}</option>}
            {runs.map((r) => (
              <option key={r.id} value={r.id}>
                {r.working ? "● " : ""}
                {title(r.order)} · {STATUS[r.status] ?? r.status}
              </option>
            ))}
          </select>
        )}
        {noRuns && !showNew && !piso && (
          <button type="button" onClick={() => setScreen("nueva")} className={cn(tool, "border border-line bg-panel text-ink hover:bg-surface-hover")}>
            <Plus size={13} aria-hidden /> {tr("Nueva sesión")}
          </button>
        )}
        <div className="inline-flex rounded border border-line bg-panel p-0.5" role="tablist" aria-label={tr("Qué mostrar")}>
          {(
            [
              ["vivo", tr("En vivo"), Radio],
              ["repetir", tr("Repetir"), RotateCcw],
              ["demo", tr("Demo"), Play],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={effective === id}
              disabled={noRuns && id === "repetir"}
              onClick={() => {
                setMode(id);
                setRound((r) => r + 1);
                setScreen("juego");
                close();
              }}
              className={cn(tool, "disabled:opacity-40", effective === id ? "bg-accent-tint font-medium text-accent-text" : "text-ink-muted hover:text-ink")}
            >
              <Icon size={13} aria-hidden /> {label}
            </button>
          ))}
        </div>
        {effective !== "vivo" && (
          <div className="inline-flex rounded border border-line bg-panel p-0.5" role="group" aria-label={tr("Velocidad")}>
            {[1, 3].map((sp) => (
              <button
                key={sp}
                type="button"
                aria-pressed={speed === sp}
                onClick={() => setSpeed(sp)}
                className={cn("h-7 rounded px-2.5 text-meta tabular-nums", speed === sp ? "bg-accent-tint font-medium text-accent-text" : "text-ink-muted hover:text-ink")}
              >
                ×{sp}
              </button>
            ))}
          </div>
        )}
        {effective === "demo" && (
          <div className="inline-flex rounded border border-line bg-panel p-0.5" role="group" aria-label={tr("Equipo de la demo")}>
            {(
              [
                [false, tr("Equipo chico")],
                [true, tr("Equipo grande")],
              ] as const
            ).map(([b, text]) => (
              <button
                key={text}
                type="button"
                aria-pressed={big === b}
                title={b ? tr("Unos 50 agentes: la cámara se mueve por la oficina y hay un minimapa") : tr("7 agentes: la oficina entra entera")}
                onClick={() => {
                  setBig(b);
                  setTower(false);
                  setFloorOpen(null);
                  setRound((r) => r + 1);
                  close();
                }}
                className={cn("h-7 rounded px-2.5 text-meta", !tower && big === b ? "bg-accent-tint font-medium text-accent-text" : "text-ink-muted hover:text-ink")}
              >
                {text}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={tower}
              title={tr("Un proyecto que se trabaja en varias PCs: un edificio con todas sus oficinas")}
              onClick={() => {
                setTower(true);
                setFloorOpen(null);
                close();
              }}
              className={cn("inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-meta", tower ? "bg-accent-tint font-medium text-accent-text" : "text-ink-muted hover:text-ink")}
            >
              <Building2 size={13} aria-hidden /> {tr("Varias oficinas")}
            </button>
          </div>
        )}
        {effective === "demo" && tower && floorOpen !== null && (
          <button
            type="button"
            onClick={() => {
              setFloorOpen(null);
              close();
            }}
            className={cn(tool, "border border-line bg-panel text-ink hover:bg-surface-hover")}
          >
            <Building2 size={13} aria-hidden /> {tr("Volver al edificio")}
            <span className="text-ink-faint">· {demoOffices[floorOpen]?.name}</span>
          </button>
        )}
        {world && !piso && (
          <button type="button" onClick={() => setDressing(true)} title={tr("Elegí cómo se ve cada agente: piel, pelo, ropa y colores")} className={cn(tool, "border border-line bg-panel text-ink hover:bg-surface-hover")}>
            <Shirt size={13} aria-hidden /> {tr("Vestir al equipo")}
          </button>
        )}
        {effective !== "vivo" && office.finished && (
          <button type="button" onClick={() => setRound((r) => r + 1)} className={cn(tool, "border border-line bg-panel text-ink hover:bg-surface-hover")}>
            <RotateCcw size={13} aria-hidden /> {tr("Ver de nuevo")}
          </button>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={!world}
            onClick={() => {
              setHit(null);
              setDetail(true);
            }} className={cn(tool, "text-ink-muted hover:bg-surface-hover hover:text-ink disabled:opacity-40")}>
            <Info size={13} aria-hidden /> {tr("La sesión")}
          </button>
          <button type="button" disabled={!world} onClick={() => setDiary(true)} className={cn(tool, "text-ink-muted hover:bg-surface-hover hover:text-ink disabled:opacity-40")}>
            <NotebookText size={13} aria-hidden /> {tr("Diario")}
            {world && world.feed.length > 0 && <span className="rounded-full bg-surface-hover px-1.5 tabular-nums text-ink-faint">{world.feed.length}</span>}
          </button>
          {world && !showNew && world.status === "done" && (
            <button type="button" onClick={() => setLevel(true)} className={cn(tool, "text-ink-muted hover:bg-surface-hover hover:text-ink")}>
              <Trophy size={13} aria-hidden /> {tr("Resultado")}
            </button>
          )}
          {/* Detener, con la sesión trabajando (lo mismo que en la sesión, con su confirmación) */}
          {realRun && !showNew && world && (world.status === "running" || world.status === "waiting_approval") && <StopButton id={realRun} onDone={() => void runsQ.refetch()} />}
          {sessionHref && !showNew && (
            <Link href={sessionHref} className={cn(tool, "text-accent-text hover:underline")}>
              {tr("Ir a la sesión")} <ExternalLink size={12} aria-hidden />
            </Link>
          )}
          <label className="ml-1 flex items-center gap-1.5 text-meta text-ink-muted">
            <input type="checkbox" checked={autoOpen} onChange={(e) => setAutoOpen(e.target.checked)} className="size-3.5 accent-[var(--color-accent)]" />
            {tr("Abrir sola al iniciar una sesión")}
          </label>
        </div>
      </div>

      <div ref={stage} className="relative min-h-0 flex-1 overflow-hidden bg-panel">
        {/* Lanzando desde un cubo: qué está pasando mientras baja a buscarlo, o por qué no se pudo */}
        {inReal && (errand || launchError) ? (
          <div role="status" className={cn("oficina-dia pointer-events-none absolute inset-x-0 top-3 z-10 mx-auto w-fit max-w-[90%]", launchError && "pointer-events-auto")}>
            <HoloFrame className="rounded-lg">
              <div className="relative z-20 px-4 py-2 text-[13px]">
                {launchError ? (
                  <span className="flex items-center gap-3" style={{ color: "#d64545" }}>
                    {tr("No se pudo lanzar: {error}", { error: launchError })}
                    <button type="button" onClick={() => setLaunchError(null)} className="hover:underline" style={{ color: HOLO.muted }}>
                      {tr("Cerrar")}
                    </button>
                  </span>
                ) : (
                  <span className="oficina-holo-glow">{tr("Lanzando {id}: va a buscar la carpeta y la sube a su piso…", { id: errand!.front })}</span>
                )}
              </div>
            </HoloFrame>
          </div>
        ) : null}
        {inReal ? (
          <BuildingScene
            offices={realOffices}
            fronts={fronts}
            label={tr("El edificio del proyecto: sus oficinas")}
            onFront={(i) => !errand && setFrontOpen(fronts[i]?.id ?? null)}
            errand={errand}
            onErrandDone={onErrandDone}
            onOpen={(i) => {
              const l = realLevels[i];
              if (!l) return;
              // La de esta PC es la Oficina de siempre; la de otra se mira por el puente, en su sesión en curso
              setPiso(l.mine || !l.pc ? null : { pc: l.pc, proyecto: l.project });
              setPicked(l.mine ? null : (l.session?.id ?? null));
              setMode("vivo");
              setInBuilding(false);
              setRound((r) => r + 1);
            }}
          />
        ) : showNew ? (
          <NuevaSesion
            onStarted={(id) => {
              // Se entra al juego con la sesión nueva, en vivo (la puesta en escena la hacen sus eventos)
              setPicked(id);
              setMode("vivo");
              setScreen("juego");
              setRound((r) => r + 1);
              close();
              void runsQ.refetch();
            }}
            onPrevious={
              runs.length
                ? () => {
                    setPicked(runs[0].id);
                    setScreen("juego");
                  }
                : null
            }
            onDemo={() => {
              setMode("demo");
              setScreen("juego");
              setRound((r) => r + 1);
            }}
          />
        ) : inTower ? (
          <BuildingScene
            offices={demoOffices}
            label={tr("El edificio del proyecto: sus oficinas")}
            onOpen={(i) => {
              // Cada ala abre su oficina de muestra (la última, con un equipo grande)
              setFloorOpen(i);
              setBig(i === demoOffices.length - 1);
              setRound((r) => r + 1);
            }}
          />
        ) : office.error ? (
          <p className="p-6 text-ui text-danger">{office.error}</p>
        ) : piso && runsQ.isError ? (
          <p className="p-6 text-ui text-danger">{runsQ.error instanceof Error ? runsQ.error.message : tr("No se pudo leer esa PC")}</p>
        ) : piso && noRuns && effective !== "demo" ? (
          <p className="p-6 text-ui text-ink-muted">{pisoActual?.nombre ?? tr("Esa PC")} {tr("no tiene sesiones en ese proyecto.")}</p>
        ) : world ? (
          <OfficeCanvas
            world={world}
            fill
            stats={stats}
            selected={selectedActor?.key ?? null}
            onPick={pick}
            vos={effective === "demo" ? null : pisoActual ? vosOf(pisoActual.nombre) : undefined}
            looks={looks}
            label={tr("Oficina de la sesión {title}", { title: world.title })} />
        ) : (
          <Cargando label={runsQ.isLoading ? tr("Buscando sesiones") : tr("Abriendo la oficina")} waiting={office.waiting} />
        )}
        {world && applying !== null && (
          <div className="absolute inset-0 z-30">
            <Cargando glass label={tr("Aplicando tu decisión")} tips={APPLY_TIPS} />
          </div>
        )}
        {world &&
          !showNew &&
          terms.map((key, i) => (
            <Terminal
              key={key}
              world={world}
              version={office.version}
              actorKey={key}
              stage={stage}
              index={i}
              onClose={() => setTerms((list) => list.filter((k) => k !== key))}
              onFicha={() => {
                setHit({ kind: "actor", key });
                setDetail(true);
              }}
              onFix={realRun && needsYou(world) ? () => setHelp(true) : null}
            />
          ))}
        {world && realRun && !showNew && <BarraComoSeguir world={world} onOpen={() => setHelp(true)} />}
        {/* La consola holográfica: la actividad, las consultas entre agentes y las devoluciones (lo de la sesión) */}
        {world && realRun && !showNew && <Consola key={realRun} runId={realRun} open={consola} onOpenChange={setConsola} />}
        {/* La llamada entrante de otra oficina: el aviso con su cámara y su nombre, hasta que atendés o la dejás.
            Al atender se abre la charla; si la dejás, queda la pastilla para responder después */}
        {world && !piso ? (
          <IncomingCall
            world={world}
            skip={meet?.call?.id ?? null}
            onAccept={(key) => {
              setCallHidden("");
              setDemoTyped((n) => n + 1);
              // A la otra oficina le llega que atendiste: recién ahí empieza la llamada en su juego y puede escribirte
              if (effective !== "demo" && callReq?.id === key)
                void boardCall({ op: "say", request: key, text: tr("Atendí la llamada."), accepted: true })
                  .then((b) => (queryClient.setQueryData(["pisos", "tablero"], b), announceFloorNews("tablero")))
                  .catch(() => toast.error(tr("No se le pudo avisar a la otra oficina: escribile desde la charla.")));
            }}
            onDecline={(key) => {
              setCallHidden(key);
              setDemoTyped((n) => n + 1);
              // A la otra oficina le llega, en la charla del pedido, que no pudiste atender (su juego corta la llamada)
              if (effective !== "demo" && callReq?.id === key)
                void boardCall({ op: "say", request: key, text: tr("Ahora no puedo atender: intentá más tarde."), busy: true })
                  .then((b) => (queryClient.setQueryData(["pisos", "tablero"], b), announceFloorNews("tablero")))
                  .catch(() => toast.error(tr("No se le pudo avisar a la otra oficina: escribile desde la charla.")));
            }}
          />
        ) : null}
        {/* Empezar una videollamada: a quién y de qué se trata; después, «Llamando…» hasta que atienden */}
        {world && !piso ? (
          <StartCall
            world={world}
            open={calling2}
            onOpenChange={(o) => {
              setCalling2(o);
              setCallHidden("");
              setDemoTyped((n) => n + 1);
            }}
            targets={callTargets}
            demo={effective === "demo"}
            line={{ available: Boolean(meet?.available), start: (t) => t.pc && meet?.start({ pc: t.pc, name: t.name, label: t.label, hue: t.hue }), hangUp: () => meet?.hangUp() }}
          />
        ) : null}
        {/* En la demo: la ventanita de la llamada que trae la demo (lo que escribís queda en el juego) */}
        {world && effective === "demo" && !calling2 && world.visit && world.visit.stage !== "leaving" && world.visit.stage !== "ringing" ? (
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex items-end">
            {callHidden === world.visit.key ? (
              <button type="button" onClick={() => setCallHidden("")} className="oficina-dia pointer-events-auto inline-flex h-9 items-center gap-2 rounded-full border bg-[rgba(255,255,255,0.96)] px-3 text-[13px] font-medium shadow" style={{ borderColor: HOLO.line, color: HOLO.text }}>
                <span className="size-2 animate-pulse rounded-full bg-[#e53935]" aria-hidden />
                {tr("Videollamada con {pc}", { pc: world.visit.from })}
              </button>
            ) : (
              <CallChat
                request={demoCall(world.visit)}
                hue={world.visit.hue}
                me={DEMO_ME}
                onClose={() => setCallHidden(world.visit?.key ?? "")}
                demo={{
                  send: (text, answer) => {
                    if (answer) setVisit(world, null, text);
                    else sayInCall(world, text, true);
                    setDemoTyped((n) => n + 1);
                  },
                  hangUp: () => {
                    closeCall(world, true);
                    setDemoTyped((n) => n + 1);
                  },
                }}
              />
            )}
          </div>
        ) : null}
        {world && callReq && myFloor && !calling2 && !(world.visit?.key === callReq.id && world.visit.stage === "ringing") ? (
          <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex items-end">
            {callHidden === callReq.id ? (
              <button type="button" onClick={() => setCallHidden("")} className="oficina-dia pointer-events-auto inline-flex h-9 items-center gap-2 rounded-full border bg-[rgba(255,255,255,0.96)] px-3 text-[13px] font-medium shadow" style={{ borderColor: HOLO.line, color: HOLO.text }}>
                <span className="size-2 animate-pulse rounded-full bg-[#e53935]" aria-hidden />
                {tr("Videollamada con {pc}", { pc: floorLabel(callWith) })}
              </button>
            ) : (
              <CallChat request={callReq} me={myFloor} onClose={() => setCallHidden(callReq.id)} />
            )}
          </div>
        ) : null}
        {world && chats.length > 0 && (
          // Los chats con los agentes (holográficos): el desplegado al costado, a la derecha, y los minimizados como
          // pastillas abajo, a su izquierda. Todos en el mismo lugar del árbol: minimizar no los reinicia (y siguen
          // leyendo, así avisan cuando el agente responde). La escena se sigue pudiendo tocar alrededor.
          <div className="pointer-events-none absolute inset-y-3 right-3 left-3 z-10 flex flex-row-reverse items-end gap-2">
            {chats.map((c) => {
              const actor = world.actors.find((a) => a.role === c.role) ?? null;
              return (
                <ChatAgente
                  key={c.role}
                  world={world}
                  runId={localRun}
                  role={c.role}
                  {...(actor ? toolOf(actor, stats) : { tool: null, model: null })}
                  minimized={c.minimized}
                  onMinimize={() => setChats((list) => list.map((x) => (x.role === c.role ? { ...x, minimized: true } : x)))}
                  onRestore={() => openChat(c.role)}
                  onClose={() => setChats((list) => list.filter((x) => x.role !== c.role))}
                  // Con el chat minimizado la respuesta va en su globo (`GloboRespuesta`): el robot solo avisa
                  onBusy={(b, answer) => setChatting(world, c.role, b, c.minimized ? null : answer)}
                  onDoing={(text) => chatDoing(world, c.role, text)}
                  stage={stage}
                  onKnock={() => knockBusy(world, c.role)}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* El detalle de lo que tocaste (o de la sesión) y el diario, encima del juego */}
      {/* El pizarrón (o la pantalla de avance) abre las tareas; un robot o su puesto, la ficha del agente (las dos,
          holográficas); lo demás, su detalle. Al cerrarse, cada una borra lo tocado solo si sigue siendo lo suyo: así
          pasar de la ficha a una tarea del pizarrón no cierra el pizarrón. */}
      {world && (
        <TableroTareas
          world={world}
          runId={localRun}
          open={detail && hit?.kind === "board"}
          focusTask={focusTask}
          onOpenChange={setDetail}
          onClosed={() => {
            setFocusTask(null);
            setHit((h) => (h?.kind === "board" ? null : h));
          }}
          sessionHref={sessionHref}
          onLocate={locateRole}
          zone={hit?.kind === "board" ? (hit.zone ?? null) : null}
        />
      )}
      {world && (
        <PanelObservabilidad
          world={world}
          stats={stats}
          panel={hit?.kind === "stats" ? hit.panel : "consumo"}
          open={detail && hit?.kind === "stats"}
          onOpenChange={setDetail}
          onClosed={() => setHit((h) => (h?.kind === "stats" ? null : h))}
          onOpenTask={openTask}
        />
      )}
      {world && (
        <FichaAgente
          world={world}
          actor={selectedActor}
          open={detail && hit?.kind === "actor"}
          onOpenChange={setDetail}
          onClosed={() => setHit((h) => (h?.kind === "actor" ? null : h))}
          onOpenTask={openTask}
          onLocate={locate}
          stats={stats}
          runId={localRun}
          decks={demoDecks}
          onChat={
            localRun
              ? (role) => {
                  openChat(role);
                  setDetail(false);
                }
              : null
          }
          sessionHref={sessionHref}
          onFix={
            realRun && needsYou(world)
              ? () => {
                  setDetail(false);
                  setHelp(true);
                }
              : null
          }
        />
      )}
      {realRun && (
        <ComoSeguir
          runId={realRun}
          open={help}
          onOpenChange={setHelp}
          onActed={() => {
            setHelp(false);
            // (Si la oficina ya se enteró, no hay nada que esperar)
            if (need) setApplying({ need, version: events });
          }}
        />
      )}
      {realRun && <Informe runId={realRun} open={report} onOpenChange={setReport} />}
      <FinNivel
        world={showNew ? null : world}
        stats={stats}
        open={level}
        onOpenChange={setLevel}
        onReport={
          realRun && world?.table.report
            ? () => {
                setLevel(false);
                setReport(true);
              }
            : null
        }
        onNew={
          effective !== "demo" && !piso
            ? () => {
                setLevel(false);
                setScreen("nueva");
              }
            : null
        }
        sessionHref={sessionHref}
      />
      {/* El rack: la verificación en curso y su historial; tu puerta (sin nada que aprobar): su detalle. Holográficas,
          como las demás ventanas de la escena */}
      <HoloDialog
        id="rack"
        open={Boolean(world) && detail && hit?.kind === "rack"}
        onOpenChange={setDetail}
        onOpenChangeComplete={(o) => !o && setHit((h) => (h?.kind === "rack" ? null : h))}
        width="w-[min(640px,calc(100vw-2rem))]"
      >
        {world && <Verificacion world={world} />}
      </HoloDialog>
      <HoloDialog
        id="detalle"
        open={Boolean(world) && detail && hit?.kind !== "board" && hit?.kind !== "actor" && hit?.kind !== "stats" && hit?.kind !== "rack"}
        onOpenChange={setDetail}
        onOpenChangeComplete={(o) => !o && setHit((h) => (h?.kind === "board" || h?.kind === "actor" || h?.kind === "stats" || h?.kind === "rack" ? h : null))}
        width="w-[min(460px,calc(100vw-2rem))]"
      >
        {world && <Detail world={world} hit={hit} sessionHref={sessionHref} />}
      </HoloDialog>
      {/* La ficha de un frente del proyecto (un cubo de la planta baja del edificio) */}
      <HoloDialog id="frente" open={Boolean(frontTask)} onOpenChange={(o) => !o && setFrontOpen(null)} width="w-[min(600px,calc(100vw-2rem))]">
          {frontTask &&
            (() => {
              const waiting = frontTask.waitingFor ?? [];
              const state = frontTask.status === "done" ? tr("Terminado") : frontTask.status === "doing" ? tr("En curso") : waiting.length ? tr("Espera a otro frente") : tr("Se puede empezar");
              // (los mismos colores que los cubos de la vereda: hecho, en curso, esperando, listo para empezar)
              const stateColor = frontTask.status === "done" ? "#6ee7a8" : frontTask.status === "doing" ? "#1d74d6" : waiting.length ? "#b7791f" : "#2f6fed";
              const who = frontTask.claim?.floor ?? frontTask.assignedTo ?? null;
              const canLaunch = frontTask.status === "todo" && !waiting.length && !project.boardOffline;
              const mineRun = frontTask.status === "doing" && frontTask.claim?.run && frontTask.claim.floor === project.myFloor ? frontTask.claim.run : null;
              const label = (text: string) => (
                <dt className="font-mono text-[11px] tracking-[0.18em] uppercase" style={{ color: HOLO.muted }}>
                  {text}
                </dt>
              );
              const link = "inline-flex h-control items-center gap-1 rounded px-2 text-[13px] hover:underline";
              return (
                <div className="oficina-holo-scroll relative min-h-0 flex-1 overflow-y-auto">
                <div className="flex flex-col gap-4 p-5 pr-12">
                  <header className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="oficina-holo-glow rounded px-2 py-0.5 font-mono text-meta font-semibold tracking-widest" style={{ border: `1px solid ${HOLO.line}`, background: "rgba(47, 111, 237,0.1)", color: "#2f6fed" }}>
                        {frontTask.id}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-meta font-medium" style={{ border: `1px solid ${stateColor}66`, background: `${stateColor}14`, color: stateColor }}>
                        <span className="size-1.5 rounded-full" style={{ background: stateColor, boxShadow: `0 0 8px ${stateColor}` }} aria-hidden />
                        {state}
                      </span>
                    </div>
                    <DialogTitle className="oficina-holo-glow text-[18px] leading-snug font-bold" style={{ color: HOLO.text }}>
                      {frontTask.title}
                    </DialogTitle>
                  </header>
                  {waiting.length || who ? (
                    <dl className="oficina-holo-item grid grid-cols-2 gap-2 text-ui">
                      {waiting.length ? (
                        <div className="rounded-md p-2.5" style={HOLO_BOX}>
                          {label(tr("Espera a"))}
                          <dd className="mt-0.5 font-mono">{waiting.join(", ")}</dd>
                        </div>
                      ) : null}
                      {who ? (
                        <div className="rounded-md p-2.5" style={HOLO_BOX}>
                          {label(frontTask.status === "todo" ? tr("Le toca a") : tr("Lo tiene"))}
                          <dd className="mt-0.5">{who}</dd>
                        </div>
                      ) : null}
                    </dl>
                  ) : null}
                  {frontTask.deliverables ? (
                    <dl className="oficina-holo-item rounded-md p-3" style={{ ...HOLO_BOX, borderLeft: `2px solid ${HOLO.line}`, animationDelay: "60ms" }}>
                      {label(tr("Qué entrega"))}
                      <dd className="mt-1 text-ui leading-relaxed break-words">{frontTask.deliverables}</dd>
                    </dl>
                  ) : null}
                  {frontTask.description ? (
                    <p className="oficina-holo-item oficina-holo-scroll max-h-44 overflow-auto rounded-md p-3 text-meta leading-relaxed break-words whitespace-pre-wrap" style={{ ...HOLO_BOX, color: HOLO.text, animationDelay: "120ms" }}>
                      {frontTask.description}
                    </p>
                  ) : null}
                  {frontTask.status === "todo" && project.boardOffline ? <p className="text-meta" style={{ color: "#b7791f" }}>{tr("No se llegó al repositorio: desde acá no se puede lanzar hasta que vuelva la conexión.")}</p> : null}
                  <div className="flex flex-wrap items-center gap-2 pt-1" style={{ borderTop: `1px solid ${HOLO.soft}`, paddingTop: 14 }}>
                    {canLaunch && frontTeams.length > 1 ? (
                      <select
                        aria-label={tr("Equipo")}
                        title={tr("Con qué equipo se lanza")}
                        className="h-control max-w-56 rounded px-2 text-[13px] outline-none"
                        style={{ border: `1px solid ${HOLO.line}`, background: "#ffffff", color: HOLO.text }}
                        value={frontTeam}
                        onChange={(e) => setFrontTeam(e.target.value)}
                      >
                        {frontTeams.map((t) => (
                          <option key={t.name} value={t.isDefault ? "" : t.name}>
                            {t.name}
                            {t.isDefault ? " " + tr("(por defecto)") : ""}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    {canLaunch ? (
                      <button
                        type="button"
                        onClick={launchOpenFront}
                        title={tr("Lanzar una sesión para esta tarea: queda tomada por esta PC y, al terminar, se da por hecha sola")}
                        className="oficina-holo-glow inline-flex h-control items-center gap-1.5 rounded px-4 text-[13px] font-semibold tracking-wide transition-[filter,transform] hover:brightness-125 active:scale-[0.98]"
                        style={{ border: "1px solid #2f6fed", background: "#2f6fed", color: "#ffffff", boxShadow: "0 2px 10px rgba(47, 111, 237,.3)" }}
                      >
                        <Play size={14} aria-hidden /> {tr("Lanzar sesión")}
                      </button>
                    ) : null}
                    {canLaunch ? (
                      <Link href={"/sessions?tarea=" + encodeURIComponent(frontTask.id)} className={link} style={{ color: "#2f6fed" }} title={tr("Abrir «Nueva sesión» para precisar la orden o sumar una especificación antes de lanzar")}>
                        {tr("Con más detalle…")}
                      </Link>
                    ) : null}
                    {mineRun ? (
                      <Link href={`/sessions/${mineRun}`} className="inline-flex h-control items-center gap-1.5 rounded px-3 text-[13px] font-medium hover:brightness-125" style={{ border: `1px solid ${HOLO.line}`, background: "rgba(47, 111, 237,0.1)", color: HOLO.text }}>
                        {tr("Ir a la sesión")} <ExternalLink size={12} aria-hidden />
                      </Link>
                    ) : null}
                    <Link href="/floors#trabajo-del-proyecto" className={link} style={{ color: "#2f6fed" }}>
                      {tr("Ver en el tablero del proyecto")}
                    </Link>
                  </div>
                </div>
                </div>
              );
            })()}
      </HoloDialog>
      <PedirAOficina open={asking} onOpenChange={setAsking} office={pisoActual?.nombre ?? null} />
      {/* Vestir al equipo (la oficina clara): se guarda en el proyecto; en la demo, solo para esta vista */}
      <LookEditor
        open={dressing && teamRoles.length > 0}
        onOpenChange={setDressing}
        roles={teamRoles}
        looks={looks}
        onSave={effective === "demo" ? async (role, look) => setDemoLooks((d) => ({ ...d, [role]: look ?? {} })) : dressed.save}
        initialRole={selectedActor?.role ?? null}
      />
      <HoloDialog id="diario" open={Boolean(world) && diary} onOpenChange={setDiary} width="w-[min(560px,calc(100vw-2rem))]">
        {world && <Feed world={world} />}
      </HoloDialog>
    </div>
  );
}

/** Tu puerta (sin nada que aprobar) o la sesión, dentro de un `HoloDialog`. */
function Detail({ world, hit, sessionHref }: { world: OfficeWorld; hit: Hit | null; sessionHref: string | null }) {
  const head = (Icon: typeof Users, text: string) => (
    <DialogTitle className="oficina-holo-glow flex items-center gap-2 text-[18px] font-bold" style={{ color: HOLO.text }}>
      <Icon size={18} aria-hidden /> {text}
    </DialogTitle>
  );
  const go = sessionHref ? (
    <Link href={sessionHref} className="inline-flex items-center gap-1 text-meta hover:underline" style={{ color: "#2f6fed" }}>
      {tr("Ir a la sesión")} <ExternalLink size={12} aria-hidden />
    </Link>
  ) : null;
  if (hit?.kind === "door") {
    return (
      <div className="flex flex-col gap-3 p-5 pr-12">
        {head(Building2, tr("Tu puerta"))}
        <p className="text-ui">{world.gate ? tr("{v1} espera tu aprobación: {message}", { v1: world.gate.role ?? "El equipo", message: world.gate.message }) : tr("Nadie espera tu aprobación. Cuando un agente necesite que apruebes algo, va a esperarte acá.")}</p>
        {world.gate && go}
      </div>
    );
  }
  const c = boardCounts(world);
  const total = c.pending + c.running + c.done + c.blocked;
  const cell = (label: string, n: number) => (
    <li className="rounded-md p-2" style={HOLO_BOX}>
      <span style={{ color: HOLO.muted }}>{label}</span> <span className="font-semibold tabular-nums">{n}</span>
    </li>
  );
  return (
    <div className="flex flex-col gap-3 p-5 pr-12">
      {head(StickyNote, tr("La sesión"))}
      <p className="line-clamp-3 text-ui font-semibold" title={world.title}>
        {world.title}
      </p>
      <p className="text-meta" style={{ color: HOLO.muted }}>
        {STATUS[world.status] ?? world.status} · {world.actors.length} {tr("en el equipo")}
        {world.questions > 0 ? " " + tr("· {v1} para vos", { v1: world.questions === 1 ? "1 consulta" : `${world.questions} consultas` }) : ""}
      </p>
      <ul className="grid grid-cols-2 gap-2 text-meta">
        {cell(tr("Por hacer"), c.pending)}
        {cell(tr("En curso"), c.running)}
        {cell(tr("Hechas"), c.done)}
        {cell(tr("Trabadas"), c.blocked)}
      </ul>
      {total === 0 && <p className="text-meta" style={{ color: HOLO.muted }}>{tr("Todavía no hay tareas en el pizarrón.")}</p>}
      <CodeFiles world={world} />
      {go}
    </div>
  );
}

/**
 * Los archivos en los que trabaja el equipo en esta sesión (el «mapa del código»): quién tocó cada uno, cuáles se
 * están cambiando ahora y, sobre todo, los **choques** —dos agentes cambiando el mismo archivo—, que van primero.
 */
function CodeFiles({ world }: { world: OfficeWorld }) {
  const files = codeMap(world);
  const sorted = [...files].sort((p, q) => Number(q.clash) - Number(p.clash) || Number(q.lit) - Number(p.lit));
  const { rows, pager } = usePaged(sorted, 6);
  if (!files.length) return null;
  const clashes = files.filter((f) => f.clash).length;
  return (
    <div className="flex flex-col gap-1.5">
      <h4 className="flex items-baseline gap-2 text-meta font-semibold uppercase tracking-wider" style={{ color: HOLO.muted }}>
        {tr("Archivos en los que trabaja el equipo")}
        {clashes > 0 && (
          <span className="normal-case tracking-normal" style={{ color: "#d64545" }}>
            {tr("{n, plural, one {# choque} other {# choques}}", { n: clashes })}
          </span>
        )}
      </h4>
      <ul className="flex flex-col gap-1 text-meta">
        {rows.map((f) => (
          <li key={f.path} className="flex items-center gap-2 rounded-md px-2 py-1" style={f.clash ? { border: "1px solid rgba(214, 69, 69, 0.5)", background: "rgba(214, 69, 69, 0.07)" } : HOLO_BOX}>
            <span className="size-1.5 shrink-0 rounded-full" style={{ background: f.clash ? "#d64545" : f.lit ? "#2f6fed" : "rgba(72, 88, 120, 0.4)" }} aria-hidden />
            <span className="min-w-0 flex-1 truncate font-mono" title={f.path}>
              {f.path}
            </span>
            <span className="shrink-0" style={{ color: f.clash ? "#d64545" : HOLO.muted }}>
              {f.clash ? tr("lo cambian dos a la vez") : f.who ? (f.write ? tr("lo cambia {who}", { who: f.who }) : tr("lo lee {who}", { who: f.who })) : ""}
            </span>
          </li>
        ))}
      </ul>
      <Pager {...pager} label={tr("Páginas de los archivos")} />
    </div>
  );
}

function Feed({ world }: { world: OfficeWorld }) {
  const { rows, pager } = usePaged(world.feed, 10);
  return (
    <div className="oficina-holo-scroll relative min-h-0 flex-1 overflow-y-auto">
      <div className="flex flex-col gap-3 p-5 pr-12">
        <DialogTitle className="oficina-holo-glow flex items-center gap-2 text-[18px] font-bold" style={{ color: HOLO.text }}>
          <StickyNote size={18} aria-hidden /> {tr("Diario de la oficina")}
        </DialogTitle>
        {world.feed.length === 0 ? (
          <p className="text-meta" style={{ color: HOLO.muted }}>
            {tr("Todavía no pasó nada.")}
          </p>
        ) : (
          <ol className="flex flex-col gap-1.5">
            {rows.map((f, i) => (
              <li key={`${pager.page}-${i}`} className="oficina-holo-item flex gap-2 rounded-md px-2.5 py-1.5 text-meta" style={{ ...HOLO_BOX, animationDelay: `${i * 30}ms` }}>
                <span className={cn("mt-1.5 inline-block size-1.5 shrink-0 rounded-full", TONE_CLASS[f.tone])} aria-hidden />
                <span className="min-w-0 flex-1 break-words">{f.text}</span>
                {f.at && (
                  <span className="shrink-0 font-mono tabular-nums" style={{ color: HOLO.muted }}>
                    {new Date(f.at).toLocaleTimeString(intlLocale(), { hour: "2-digit", minute: "2-digit" })}
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
        <Pager {...pager} label={tr("Páginas del diario")} />
      </div>
    </div>
  );
}
