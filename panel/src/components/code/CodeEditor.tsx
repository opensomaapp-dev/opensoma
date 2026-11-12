"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Editor, { loader, type Monaco, type OnMount } from "@monaco-editor/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  Copy,
  ExternalLink,
  Files,
  FilePlus,
  FolderPlus,
  GitBranch,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  MessagesSquare,
  Pencil,
  RefreshCw,
  Search,
  SquareTerminal,
  Trash2,
  X,
} from "lucide-react";
import type { editor as MonacoEditor } from "monaco-editor";
import { toast } from "sonner";
import { FileIcon } from "@/components/revision/FileIcon";
import { TerminalPanel } from "@/components/revision/TerminalPanel";
import { type ChatContext, EditorChat } from "@/components/code/EditorChat";
import { type CommentDraft, CommentsPanel } from "@/components/code/CommentsPanel";
import { usePreferences } from "@/components/layout/preferences-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { type CodeEntry, type CodeFile, type SearchHit, codeAction, getCodeComments, getCodeFile, getGitStatus, listCodeDir, listCodeFiles, searchCode } from "@/lib/api/code";
import { cn } from "@/lib/utils";
import { Loading } from "@/components/feedback/Loading";
import { tr } from "@/i18n/text";

// El editor (Monaco, el mismo de VS Code) se carga desde el panel: sin internet
loader.config({ paths: { vs: "/api/monaco" } });

type Editor = Parameters<OnMount>[0];
type GitMark = "M" | "A" | "D" | "U";

const GIT_COLOR: Record<GitMark, string> = { M: "text-warn", A: "text-ok", U: "text-ok", D: "text-danger" };
const GIT_LABEL: Record<GitMark, string> = { M: "modificado", A: "nuevo", U: tr("nuevo (sin seguimiento)"), D: "borrado" };

const store = {
  get<T>(key: string, fallback: T): T {
    try {
      const v = localStorage.getItem(`opensoma.codigo.${key}`);
      return v === null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(`opensoma.codigo.${key}`, JSON.stringify(value));
    } catch {
      /* sin almacenamiento */
    }
  },
};

/**
 * Código: el proyecto en un editor como VS Code. Explorador, pestañas, Ctrl+S guarda, Ctrl+P abre un archivo,
 * Ctrl+Shift+F busca en todo el proyecto, Ctrl+` abre la terminal y git marca lo que cambió. A la derecha, el chat con
 * un agente: lo seleccionado se le pasa con Ctrl+L (como en Cursor) y lo que cambie aparece en el editor.
 */
export function CodeEditor() {
  const qc = useQueryClient();
  const { theme } = usePreferences();
  const [view, setView] = useState<"files" | "search">("files");
  const [sideOpen, setSideOpen] = useState(true);
  const [sideW, setSideW] = useState(() => store.get("ancho", 280));
  const [tabs, setTabs] = useState<string[]>(() => store.get("pestanas", []));
  const [current, setCurrent] = useState<string | null>(() => store.get<string | null>("actual", null));
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [term, setTerm] = useState(() => store.get("terminal", false));
  const [termH, setTermH] = useState(260);
  const [quickOpen, setQuickOpen] = useState(false);
  const [cursor, setCursor] = useState({ line: 1, col: 1, lang: "" });
  const [modelTick, setModelTick] = useState(0); // cambia cuando el editor muestra otro archivo
  // Chat con un agente (a la derecha) y lo que se le va a pasar como contexto
  const [chatOpen, setChatOpen] = useState(() => store.get("chat", false));
  const [chatW, setChatW] = useState(() => store.get("anchoChat", 380));
  const [contexts, setContexts] = useState<ChatContext[]>([]);
  const [chatFocus, setChatFocus] = useState(0);
  const [selBtn, setSelBtn] = useState<null | { top: number; left: number }>(null);
  // Panel derecho: comentarios para el equipo o chat con un agente
  const [rightView, setRightView] = useState<"chat" | "comments">(() => store.get("vistaDerecha", "chat"));
  const [commentDraft, setCommentDraft] = useState<CommentDraft | null>(null);
  const decorations = useRef<MonacoEditor.IEditorDecorationsCollection | null>(null);
  const [ask, setAsk] = useState<null | { title: string; label: string; value: string; onOk: (v: string) => Promise<void> }>(null);
  const editorRef = useRef<Editor | null>(null);
  const monacoRef = useRef<Monaco | null>(null);
  const saved = useRef<Record<string, number>>({}); // versión guardada de cada archivo
  const mtimes = useRef<Record<string, number>>({});
  const reveal = useRef<{ path: string; line: number } | null>(null);
  const searchBox = useRef<HTMLInputElement>(null);

  useEffect(() => store.set("pestanas", tabs), [tabs]);
  useEffect(() => store.set("actual", current), [current]);
  useEffect(() => store.set("ancho", sideW), [sideW]);
  useEffect(() => store.set("terminal", term), [term]);
  useEffect(() => store.set("chat", chatOpen), [chatOpen]);
  useEffect(() => store.set("vistaDerecha", rightView), [rightView]);
  const showRight = (v: "chat" | "comments") => {
    if (chatOpen && rightView === v) setChatOpen(false);
    else {
      setRightView(v);
      setChatOpen(true);
    }
  };
  useEffect(() => store.set("anchoChat", chatW), [chatW]);

  const git = useQuery({ queryKey: ["code-git"], queryFn: getGitStatus, refetchInterval: 5000 });
  const marks = useMemo(() => git.data?.files ?? {}, [git.data]);
  const comments = useQuery({ queryKey: ["code-comments"], queryFn: getCodeComments, refetchInterval: 5000 });
  const draftCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of comments.data?.comments ?? []) if (c.status === "borrador") m[c.file] = (m[c.file] ?? 0) + 1;
    return m;
  }, [comments.data]);
  const draftTotal = Object.values(draftCounts).reduce((a, b) => a + b, 0);
  const file = useQuery({ queryKey: ["code-file", current], queryFn: () => getCodeFile(current!), enabled: Boolean(current), refetchInterval: 4000, retry: false });

  const open = useCallback((path: string, line?: number) => {
    setTabs((t) => (t.includes(path) ? t : [...t, path]));
    setCurrent(path);
    if (line) reveal.current = { path, line };
  }, []);

  const close = useCallback(
    (path: string) => {
      if (dirty[path] && !window.confirm(tr("{path} tiene cambios sin guardar. ¿Cerrarlo igual?", { path }))) return;
      const m = monacoRef.current?.editor.getModel(monacoRef.current.Uri.parse(path));
      m?.dispose();
      delete saved.current[path];
      setDirty((d) => ({ ...d, [path]: false }));
      setTabs((t) => {
        const i = t.indexOf(path);
        const rest = t.filter((x) => x !== path);
        if (path === current) setCurrent(rest[i] ?? rest[i - 1] ?? null);
        return rest;
      });
    },
    [current, dirty],
  );

  const save = useCallback(async () => {
    const ed = editorRef.current;
    const model = ed?.getModel();
    if (!ed || !model || !current) return;
    const path = current;
    try {
      const r = await codeAction<{ mtime: number }>({ action: "save", path, content: model.getValue() });
      saved.current[path] = model.getAlternativeVersionId();
      mtimes.current[path] = r.mtime;
      setDirty((d) => ({ ...d, [path]: false }));
      qc.invalidateQueries({ queryKey: ["code-git"] });
      qc.invalidateQueries({ queryKey: ["code-file", path] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr("No se pudo guardar"));
    }
  }, [current, qc]);
  // Lo seleccionado (o la línea del cursor) va al chat como contexto, con su archivo y sus líneas
  const addToChat = useCallback(() => {
    const ed = editorRef.current;
    const model = ed?.getModel();
    const sel = ed?.getSelection();
    setRightView("chat");
    setChatOpen(true);
    setChatFocus((n) => n + 1);
    if (!ed || !model || !sel || !current) return;
    const from = sel.isEmpty() ? sel.startLineNumber : sel.startLineNumber;
    const to = sel.isEmpty() ? sel.startLineNumber : sel.endColumn === 1 && sel.endLineNumber > sel.startLineNumber ? sel.endLineNumber - 1 : sel.endLineNumber;
    const text = sel.isEmpty() ? model.getLineContent(from) : model.getValueInRange(sel);
    if (!text.trim()) return;
    const name = current.split("/").pop() ?? current;
    setContexts((all) => [
      ...all,
      { id: `${Date.now()}`, kind: "code", label: from === to ? `${name}:${from}` : `${name}:${from}-${to}`, path: current, from, to, lang: model.getLanguageId(), text },
    ]);
    setSelBtn(null);
  }, [current]);
  const addToChatRef = useRef(addToChat);
  useEffect(() => {
    addToChatRef.current = addToChat;
  }, [addToChat]);
  const startComment = useCallback(
    (atLine?: number, wholeFile = false) => {
      if (!current) return;
      const ed = editorRef.current;
      const model = ed?.getModel();
      let draft: CommentDraft = { file: current, line: null, endLine: null, excerpt: "" };
      if (!wholeFile && ed && model) {
        const sel = ed.getSelection();
        if (atLine) draft = { file: current, line: atLine, endLine: null, excerpt: model.getLineContent(atLine) };
        else if (sel && !sel.isEmpty()) {
          const to = sel.endColumn === 1 && sel.endLineNumber > sel.startLineNumber ? sel.endLineNumber - 1 : sel.endLineNumber;
          draft = { file: current, line: sel.startLineNumber, endLine: to > sel.startLineNumber ? to : null, excerpt: model.getValueInRange(sel).slice(0, 4000) };
        } else if (sel) draft = { file: current, line: sel.startLineNumber, endLine: null, excerpt: model.getLineContent(sel.startLineNumber) };
      }
      setCommentDraft(draft);
      (document.activeElement as HTMLElement | null)?.blur();
      setRightView("comments");
      setChatOpen(true);
      setSelBtn(null);
    },
    [current],
  );
  const startCommentRef = useRef(startComment);
  useEffect(() => {
    startCommentRef.current = startComment;
  }, [startComment]);
  const revealComment = (path: string, line: number | null) => open(path, line ?? undefined);

  // Marcas de los comentarios en el código: punto en el margen, la línea resaltada y el texto al pasar el mouse
  useEffect(() => {
    const ed = editorRef.current;
    const monaco = monacoRef.current;
    if (!ed || !monaco) return;
    const list = (comments.data?.comments ?? []).filter((c) => c.file === current && c.line && c.taskStatus !== "done");
    const decs = list.map((c) => ({
      range: new monaco.Range(c.line!, 1, c.endLine ?? c.line!, 1),
      options: {
        isWholeLine: true,
        className: c.status === "borrador" ? "osm-comment-line" : "osm-comment-line-sent",
        glyphMarginClassName: c.status === "borrador" ? "osm-comment-glyph" : "osm-comment-glyph-sent",
        glyphMarginHoverMessage: { value: tr("**{v1}** {text}", { v1: c.status === "borrador" ? "Comentario sin enviar" : `Enviado (${c.task})`, text: c.text }) },
        hoverMessage: { value: `💬 ${c.text}` },
      },
    }));
    const collection = decorations.current ?? ed.createDecorationsCollection();
    decorations.current = collection;
    collection.set(decs);
  }, [comments.data, current, modelTick]);

  const fromTerminal = (text: string) => {
    setContexts((all) => [...all, { id: `${Date.now()}`, kind: "terminal", label: tr("Terminal"), text }]);
    setRightView("chat");
    setChatOpen(true);
    setChatFocus((n) => n + 1);
  };

  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  // Si el archivo cambió en disco (un agente lo editó) y acá no hay cambios sin guardar, se actualiza solo
  useEffect(() => {
    const d = file.data;
    const model = editorRef.current?.getModel();
    const monaco = monacoRef.current;
    if (!d || d.content === null || !model || !monaco || model.uri.path !== monaco.Uri.parse(d.path).path) return;
    const known = mtimes.current[d.path];
    if (known !== undefined && d.mtime <= known) return; // una lectura vieja (por ejemplo, de antes de guardar) no pisa nada
    mtimes.current[d.path] = d.mtime;
    if (dirty[d.path]) return;
    // Se compara sin mirar los finales de línea (Windows/Linux): el editor usa uno solo
    const onDisk = d.content.replace(/\r\n/g, "\n");
    if (model.getValue(monaco.editor.EndOfLinePreference.LF) === onDisk) return;
    model.pushEditOperations([], [{ range: model.getFullModelRange(), text: d.content }], () => null);
    saved.current[d.path] = model.getAlternativeVersionId();
    setDirty((x) => ({ ...x, [d.path]: false }));
  }, [file.data, dirty, modelTick]);

  // Atajos de la ventana (los de adentro del editor los maneja Monaco)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === "p" && !e.shiftKey) {
        e.preventDefault();
        setQuickOpen(true);
      } else if (k === "f" && e.shiftKey) {
        e.preventDefault();
        setSideOpen(true);
        setView("search");
        setTimeout(() => searchBox.current?.focus(), 0);
      } else if (k === "e" && e.shiftKey) {
        e.preventDefault();
        setSideOpen(true);
        setView("files");
      } else if (e.key === "`" || e.code === "Backquote") {
        e.preventDefault();
        setTerm((v) => !v);
      } else if (k === "m" && e.altKey) {
        e.preventDefault();
        startCommentRef.current();
      } else if (k === "l" && e.shiftKey) {
        e.preventDefault();
        setRightView("chat");
        setChatOpen((v) => !v);
      } else if (k === "l" || k === "i") {
        e.preventDefault();
        addToChatRef.current();
      } else if (k === "b" && !e.shiftKey) {
        e.preventDefault();
        setSideOpen((v) => !v);
      } else if (k === "s" && !e.shiftKey) {
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Avisar antes de salir con cambios sin guardar
  const anyDirty = Object.values(dirty).some(Boolean);
  useEffect(() => {
    if (!anyDirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [anyDirty]);

  const onMount: OnMount = (ed, monaco) => {
    editorRef.current = ed;
    monacoRef.current = monaco;
    ed.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => void saveRef.current());
    ed.addAction({
      id: "opensoma.agregarAlChat",
      label: tr("Agregar al chat"),
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyL, monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyI],
      contextMenuGroupId: "navigation",
      contextMenuOrder: 0,
      run: () => addToChatRef.current(),
    });
    ed.addAction({
      id: "opensoma.comentar",
      label: tr("Comentar (pedir un cambio al equipo)"),
      keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Alt | monaco.KeyCode.KeyM],
      contextMenuGroupId: "navigation",
      contextMenuOrder: 1,
      run: () => startCommentRef.current(),
    });
    ed.onMouseDown((e) => {
      if (e.target.type === monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN && e.target.position) startCommentRef.current(e.target.position.lineNumber);
    });
    const placeSelBtn = () => {
      const sel = ed.getSelection();
      if (!sel || sel.isEmpty()) return setSelBtn(null);
      const pos = ed.getScrolledVisiblePosition({ lineNumber: sel.startLineNumber, column: 1 });
      const layout = ed.getLayoutInfo();
      if (!pos || pos.top < 0 || pos.top > layout.height - 20) return setSelBtn(null);
      setSelBtn({ top: Math.max(0, pos.top - 26), left: Math.min(layout.contentLeft + 12, layout.width - 330) });
    };
    ed.onDidChangeCursorSelection(placeSelBtn);
    ed.onDidScrollChange(placeSelBtn);
    ed.onDidChangeCursorPosition((e) => setCursor((c) => ({ ...c, line: e.position.lineNumber, col: e.position.column })));
    ed.onDidChangeModel(() => {
      setCursor((c) => ({ ...c, lang: ed.getModel()?.getLanguageId() ?? "" }));
      setModelTick((t) => t + 1);
    });
    ed.onDidChangeModelContent(() => {
      const m = ed.getModel();
      if (!m) return;
      const p = pathOf(m.uri.path);
      if (saved.current[p] === undefined) return;
      const isDirty = m.getAlternativeVersionId() !== saved.current[p];
      setDirty((d) => (d[p] === isDirty ? d : { ...d, [p]: isDirty }));
    });
    afterModel(ed);
  };

  // Al cambiar de archivo: la versión guardada y, si se pidió, ir a una línea
  const afterModel = (ed: Editor) => {
    const m = ed.getModel();
    if (!m) return;
    const p = pathOf(m.uri.path);
    if (saved.current[p] === undefined) saved.current[p] = m.getAlternativeVersionId();
    const lang = m.getLanguageId();
    setCursor((c) => (c.lang === lang ? c : { ...c, lang }));
    const r = reveal.current;
    if (r && r.path === p) {
      reveal.current = null;
      ed.revealLineInCenter(r.line);
      ed.setPosition({ lineNumber: r.line, column: 1 });
      ed.focus();
    }
  };
  useEffect(() => {
    if (editorRef.current && file.data?.path === current) afterModel(editorRef.current);
  });

  const beforeMount = (monaco: Monaco) => {
    monaco.editor.defineTheme("opensoma-oscuro", {
      base: "vs-dark",
      inherit: true,
      rules: [],
      colors: { "editor.background": "#000000", "editorGutter.background": "#000000", "minimap.background": "#050505" },
    });
  };

  const drag = (e: React.PointerEvent) => {
    const startX = e.clientX;
    const startW = sideW;
    const move = (ev: PointerEvent) => setSideW(Math.min(Math.max(180, startW + ev.clientX - startX), 640));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const dragChat = (e: React.PointerEvent) => {
    const startX = e.clientX;
    const startW = chatW;
    const move = (ev: PointerEvent) => setChatW(Math.min(Math.max(280, startW - (ev.clientX - startX)), 820));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // Acciones del explorador (crear, renombrar, borrar) con un cuadro para el nombre
  const refreshTree = () => {
    qc.invalidateQueries({ queryKey: ["code-dir"] });
    qc.invalidateQueries({ queryKey: ["code-files"] });
    qc.invalidateQueries({ queryKey: ["code-git"] });
  };
  const create = (dir: string, type: "file" | "dir") =>
    setAsk({
      title: type === "file" ? tr("Nuevo archivo") : tr("Nueva carpeta"),
      label: dir ? tr("Dentro de {dir}/", { dir }) : tr("En la raíz del proyecto"),
      value: "",
      onOk: async (name) => {
        const p = dir ? `${dir}/${name}` : name;
        await codeAction({ action: "create", path: p, type });
        refreshTree();
        if (type === "file") open(p);
      },
    });
  const rename = (p: string) =>
    setAsk({
      title: tr("Renombrar"),
      label: p,
      value: p.split("/").pop() ?? p,
      onOk: async (name) => {
        const to = [...p.split("/").slice(0, -1), name].join("/");
        await codeAction({ action: "rename", path: p, to });
        setTabs((t) => t.map((x) => (x === p ? to : x.startsWith(`${p}/`) ? to + x.slice(p.length) : x)));
        if (current === p) setCurrent(to);
        refreshTree();
      },
    });
  const remove = async (p: string, type: "file" | "dir") => {
    if (!window.confirm(tr("¿Borrar {v1} {p}? No se puede deshacer (salvo con git).", { v1: type === "dir" ? tr("la carpeta") : tr("el archivo"), p }))) return;
    try {
      await codeAction({ action: "delete", path: p });
      for (const t of tabs.filter((x) => x === p || x.startsWith(`${p}/`))) {
        setDirty((d) => ({ ...d, [t]: false }));
        setTabs((all) => all.filter((x) => x !== t));
        if (current === t) setCurrent(null);
      }
      refreshTree();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr("No se pudo borrar"));
    }
  };

  const d = file.data;
  return (
    <div className="flex h-full min-h-0 flex-col bg-panel">
      <div className="flex min-h-0 flex-1">
        {/* Barra de actividad */}
        <nav className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-line py-2" aria-label={tr("Vistas del editor")}>
          <ActivityButton active={sideOpen && view === "files"} label={tr("Explorador (Ctrl+Shift+E)")} onClick={() => (sideOpen && view === "files" ? setSideOpen(false) : (setSideOpen(true), setView("files")))}>
            <Files size={20} />
          </ActivityButton>
          <ActivityButton
            active={sideOpen && view === "search"}
            label={tr("Buscar en el proyecto (Ctrl+Shift+F)")}
            onClick={() => (sideOpen && view === "search" ? setSideOpen(false) : (setSideOpen(true), setView("search"), setTimeout(() => searchBox.current?.focus(), 0)))}
          >
            <Search size={20} />
          </ActivityButton>
          <ActivityButton active={term} label={tr("Terminal (Ctrl+`)")} onClick={() => setTerm((v) => !v)}>
            <SquareTerminal size={20} />
          </ActivityButton>
          <ActivityButton active={chatOpen && rightView === "comments"} label={tr("Comentarios para el equipo")} onClick={() => showRight("comments")}>
            <MessageSquare size={20} />
          </ActivityButton>
          <ActivityButton active={chatOpen && rightView === "chat"} label={tr("Chat con un agente (Ctrl+Shift+L)")} onClick={() => showRight("chat")}>
            <MessagesSquare size={20} />
          </ActivityButton>
        </nav>

        {/* Panel lateral */}
        {sideOpen ? (
          <aside className="relative flex shrink-0 flex-col border-r border-line" style={{ width: sideW }}>
            {view === "files" ? (
              <Explorer current={current} marks={marks} comments={draftCounts} onOpen={open} onCreate={create} onRename={rename} onDelete={remove} onRefresh={refreshTree} />
            ) : (
              <SearchView inputRef={searchBox} onOpen={open} />
            )}
            <div onPointerDown={drag} className="absolute inset-y-0 -right-0.5 w-1 cursor-col-resize hover:bg-accent/40" title={tr("Arrastrá para cambiar el ancho")} />
          </aside>
        ) : null}

        {/* Editor */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-9 shrink-0 border-b border-line">
          <div className="flex min-w-0 flex-1 items-stretch overflow-x-auto" role="tablist" aria-label={tr("Archivos abiertos")}>
            {tabs.map((t) => (
              <div
                key={t}
                role="tab"
                aria-selected={t === current}
                title={t}
                onClick={() => setCurrent(t)}
                onAuxClick={(e) => e.button === 1 && close(t)}
                className={cn(
                  "group flex shrink-0 cursor-pointer items-center gap-1.5 border-r border-line px-3 text-ui",
                  t === current ? "border-t-2 border-t-accent bg-panel text-ink" : "border-t-2 border-t-transparent bg-surface-sunk text-ink-muted hover:text-ink",
                )}
              >
                <FileIcon name={t} size={14} />
                <span className={cn(marks[t] && GIT_COLOR[marks[t]])}>{t.split("/").pop()}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    close(t);
                  }}
                  className={cn("ml-1 grid size-4 place-items-center rounded hover:bg-surface-hover", dirty[t] ? "" : "opacity-0 group-hover:opacity-100", t === current && "opacity-100")}
                  aria-label={tr("Cerrar {t}", { t })}
                >
                  {dirty[t] ? <span className="size-2 rounded-full bg-ink group-hover:hidden" /> : null}
                  <X size={12} className={cn(dirty[t] && "hidden group-hover:block")} />
                </button>
              </div>
            ))}
          </div>
            <div className="flex shrink-0 items-center gap-1 border-l border-line px-1.5">
              <button
                type="button"
                onClick={() => setTerm((v) => !v)}
                className={cn("inline-flex h-7 items-center gap-1 rounded px-2 text-meta", term ? "bg-surface-hover text-ink" : "text-ink-muted hover:bg-surface-hover hover:text-ink")}
                title={tr("Terminal (Ctrl+`)")}
              >
                <SquareTerminal size={14} /> {tr("Terminal")}
              </button>
              <button
                type="button"
                onClick={() => showRight("comments")}
                className={cn("inline-flex h-7 items-center gap-1 rounded px-2 text-meta", chatOpen && rightView === "comments" ? "bg-surface-hover text-ink" : "text-ink-muted hover:bg-surface-hover hover:text-ink")}
                title={tr("Comentarios para el equipo (Ctrl+Alt+M comenta lo seleccionado)")}
              >
                <MessageSquare size={14} /> {tr("Comentarios")}
                {draftTotal ? <span className="rounded-full bg-warn px-1.5 text-[10px] font-semibold text-black">{draftTotal}</span> : null}
              </button>
              <button
                type="button"
                onClick={() => showRight("chat")}
                className={cn("inline-flex h-7 items-center gap-1 rounded px-2 text-meta", chatOpen && rightView === "chat" ? "bg-surface-hover text-ink" : "text-ink-muted hover:bg-surface-hover hover:text-ink")}
                title={tr("Chat con un agente (Ctrl+Shift+L)")}
              >
                <MessagesSquare size={14} /> {tr("Chat")}
              </button>
            </div>
          </div>
          {current ? (
            <div className="flex h-6 shrink-0 items-center gap-1 overflow-hidden whitespace-nowrap px-3 text-meta text-ink-faint">
              {current.split("/").map((part, i, all) => (
                <span key={i} className="flex items-center gap-1">
                  {i ? <ChevronRight size={11} /> : null}
                  <span className={i === all.length - 1 ? "text-ink-muted" : ""}>{part}</span>
                </span>
              ))}
              {d?.content !== null && d ? (
                <button type="button" className="ml-auto inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-warn hover:underline" onClick={() => startComment(undefined, true)} title={tr("Pedir un cambio sobre todo el archivo")}>
                  <MessageSquare size={11} /> {tr("Comentar el archivo")}
                </button>
              ) : null}
              {d?.content !== null && d ? (
                <button type="button" className="ml-3 inline-flex shrink-0 items-center gap-1 whitespace-nowrap hover:text-ink" onClick={() => void codeAction({ action: "open", path: current })} title={tr("Abrir con la aplicación del sistema")}>
                  <ExternalLink size={11} /> {tr("Abrir afuera")}
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="relative min-h-0 flex-1">
            {selBtn && current ? (
              <div className="absolute z-10 flex gap-1" style={{ top: selBtn.top, left: selBtn.left }}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => startComment()}
                  className="inline-flex items-center gap-1.5 rounded border border-warn bg-panel px-2 py-0.5 text-[11px] font-medium text-warn shadow-float hover:bg-warn/10"
                  title={tr("Pedirle un cambio al equipo sobre esto (Ctrl+Alt+M)")}
                >
                  <MessageSquare size={12} /> {tr("Comentar")}
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={addToChat}
                  className="inline-flex items-center gap-1.5 rounded border border-accent bg-panel px-2 py-0.5 text-[11px] font-medium text-accent-text shadow-float hover:bg-accent-tint"
                >
                  <MessageSquarePlus size={12} /> {tr("Agregar al chat")} <kbd className="font-mono text-ink-faint">Ctrl+L</kbd>
                </button>
              </div>
            ) : null}
            {!current ? (
              <Welcome onQuickOpen={() => setQuickOpen(true)} onSearch={() => (setSideOpen(true), setView("search"), setTimeout(() => searchBox.current?.focus(), 0))} />
            ) : file.isError ? (
              <Centered>
                <p>{file.error instanceof Error ? file.error.message : tr("No se pudo abrir el archivo")}</p>
                <Button variant="secondary" size="sm" onClick={() => close(current)}>
                  {tr("Cerrar pestaña")}
                </Button>
              </Centered>
            ) : !d || d.path !== current ? (
              <Centered>
                <Loader2 className="animate-spin" size={18} />
              </Centered>
            ) : d.content === null ? (
              <Centered>
                <p>{d.binary ? tr("Este archivo no es de texto.") : tr("Es muy grande para el editor ({v1} MB).", { v1: (d.size / 1024 / 1024).toFixed(1) })}</p>
                <Button variant="secondary" size="sm" onClick={() => void codeAction({ action: "open", path: current })}>
                  <ExternalLink size={14} /> {tr("Abrir con la aplicación del sistema")}
                </Button>
              </Centered>
            ) : (
              <Editor
                path={current}
                defaultValue={d.content}
                theme={theme === "dark" ? "opensoma-oscuro" : "vs"}
                beforeMount={beforeMount}
                onMount={onMount}
                keepCurrentModel
                saveViewState
                loading={<Loader2 className="animate-spin text-ink-muted" size={18} />}
                options={{
                  fontSize: 13,
                  fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
                  minimap: { enabled: true },
                  automaticLayout: true,
                  scrollBeyondLastLine: false,
                  renderWhitespace: "selection",
                  smoothScrolling: true,
                  bracketPairColorization: { enabled: true },
                  guides: { bracketPairs: true, indentation: true },
                  stickyScroll: { enabled: true },
                  tabSize: 2,
                  detectIndentation: true,
                  wordWrap: "off",
                  mouseWheelZoom: true,
                  glyphMargin: true,
                }}
              />
            )}
          </div>

          {term ? <TerminalPanel runId="codigo" height={termH} onResize={setTermH} onHide={() => setTerm(false)} onSendToChat={fromTerminal} /> : null}
        </div>

        {chatOpen ? (
          <aside className="relative flex shrink-0 flex-col border-l border-line" style={{ width: chatW }}>
            <div onPointerDown={(e) => dragChat(e)} className="absolute inset-y-0 -left-0.5 z-10 w-1 cursor-col-resize hover:bg-accent/40" title={tr("Arrastrá para cambiar el ancho")} />
            <div className="flex h-8 shrink-0 items-stretch border-b border-line text-meta" role="tablist">
              {(["comments", "chat"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={rightView === v}
                  onClick={() => setRightView(v)}
                  className={cn("inline-flex flex-1 items-center justify-center gap-1.5 border-b-2", rightView === v ? "border-accent font-medium text-ink" : "border-transparent text-ink-muted hover:text-ink")}
                >
                  {v === "comments" ? <MessageSquare size={13} /> : <MessagesSquare size={13} />}
                  {v === "comments" ? tr("Comentarios") : tr("Chat")}
                  {v === "comments" && draftTotal ? <span className="rounded-full bg-warn px-1.5 text-[10px] font-semibold text-black">{draftTotal}</span> : null}
                </button>
              ))}
            </div>
            {rightView === "comments" ? (
              <CommentsPanel query={comments} draft={commentDraft} onCancelDraft={() => setCommentDraft(null)} onReveal={revealComment} currentFile={current} />
            ) : (
              <EditorChat contexts={contexts} setContexts={setContexts} focusKey={chatFocus} currentFile={current} onClose={() => setChatOpen(false)} />
            )}
          </aside>
        ) : null}
      </div>

      {/* Barra de estado */}
      <footer className="flex h-6 shrink-0 items-center gap-4 border-t border-line bg-accent/15 px-3 text-[11px] text-ink-muted">
        {git.data?.branch ? (
          <span className="inline-flex items-center gap-1" title={tr("Rama de git")}>
            <GitBranch size={12} /> {git.data.branch}
          </span>
        ) : null}
        {Object.keys(marks).length ? <span>{Object.keys(marks).length} {tr("cambios")}</span> : null}
        {anyDirty ? <span className="text-warn">{tr("● sin guardar (Ctrl+S)")}</span> : null}
        <span className="ml-auto" />
        {current && d?.content !== null ? (
          <>
            <span>
              {tr("Lín")} {cursor.line}{tr(", col")} {cursor.col}
            </span>
            <span>UTF-8</span>
            <span>{cursor.lang}</span>
          </>
        ) : null}
        <button type="button" className="hover:text-ink" onClick={() => setQuickOpen(true)}>
          {tr("Ctrl+P abrir archivo")}
        </button>
      </footer>

      <QuickOpen open={quickOpen} onClose={() => setQuickOpen(false)} onPick={(p) => open(p)} />
      <NameDialog ask={ask} onClose={() => setAsk(null)} />
    </div>
  );
}

const pathOf = (uriPath: string) => uriPath.replace(/^\//, "");

function ActivityButton({ active, label, onClick, children }: { active: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn("grid size-9 place-items-center rounded border-l-2", active ? "border-accent text-ink" : "border-transparent text-ink-faint hover:text-ink")}
    >
      {children}
    </button>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center gap-3 text-ui text-ink-muted">{children}</div>;
}

function Welcome({ onQuickOpen, onSearch }: { onQuickOpen: () => void; onSearch: () => void }) {
  const rows: [string, string, (() => void) | null][] = [
    [tr("Abrir un archivo"), "Ctrl+P", onQuickOpen],
    [tr("Buscar en el proyecto"), "Ctrl+Shift+F", onSearch],
    [tr("Mostrar u ocultar la terminal"), "Ctrl+`", null],
    [tr("Agregar lo seleccionado al chat"), "Ctrl+L", null],
    [tr("Comentar (pedir un cambio al equipo)"), "Ctrl+Alt+M", null],
    [tr("Mostrar u ocultar el chat"), "Ctrl+Shift+L", null],
    [tr("Guardar"), "Ctrl+S", null],
    [tr("Mostrar u ocultar el panel lateral"), "Ctrl+B", null],
  ];
  return (
    <div className="flex h-full items-center justify-center">
      <div className="flex w-80 flex-col gap-2">
        <p className="mb-2 text-[15px] font-semibold text-ink">{tr("Código del proyecto")}</p>
        {rows.map(([label, keys, fn]) => (
          <button key={label} type="button" disabled={!fn} onClick={fn ?? undefined} className="flex items-center justify-between text-ui text-ink-muted enabled:hover:text-accent-text">
            <span>{label}</span>
            <kbd className="rounded border border-line bg-surface-sunk px-1.5 font-mono text-[11px]">{keys}</kbd>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ───────────── Explorador ───────────── */

type TreeProps = {
  current: string | null;
  marks: Record<string, GitMark>;
  comments: Record<string, number>;
  onOpen: (p: string) => void;
  onCreate: (dir: string, type: "file" | "dir") => void;
  onRename: (p: string) => void;
  onDelete: (p: string, type: "file" | "dir") => void;
  onRefresh: () => void;
};

function Explorer(props: TreeProps) {
  const [expanded, setExpanded] = useState<string[]>(() => store.get("carpetas", []));
  const [menu, setMenu] = useState<null | { x: number; y: number; entry: CodeEntry | null }>(null);
  const [selectedDir, setSelectedDir] = useState("");
  useEffect(() => store.set("carpetas", expanded), [expanded]);
  // Carpetas que tienen algo cambiado adentro (para marcarlas como en VS Code)
  const dirtyDirs = useMemo(() => {
    const s = new Set<string>();
    for (const p of Object.keys(props.marks)) {
      const parts = p.split("/");
      for (let i = 1; i < parts.length; i++) s.add(parts.slice(0, i).join("/"));
    }
    return s;
  }, [props.marks]);
  const toggle = (p: string) => {
    setSelectedDir(p);
    setExpanded((e) => (e.includes(p) ? e.filter((x) => x !== p) : [...e, p]));
  };

  useEffect(() => {
    if (!menu) return;
    const h = () => setMenu(null);
    window.addEventListener("click", h);
    window.addEventListener("blur", h);
    return () => {
      window.removeEventListener("click", h);
      window.removeEventListener("blur", h);
    };
  }, [menu]);

  const dirOf = (e: CodeEntry | null) => (!e ? "" : e.type === "dir" ? e.path : e.path.split("/").slice(0, -1).join("/"));

  return (
    <div className="flex min-h-0 flex-1 flex-col" onContextMenu={(e) => (e.preventDefault(), setMenu({ x: e.clientX, y: e.clientY, entry: null }))}>
      <div className="flex h-9 shrink-0 items-center gap-0.5 border-b border-line px-3">
        <span className="flex-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{tr("Proyecto")}</span>
        <IconBtn label={tr("Nuevo archivo")} onClick={() => props.onCreate(selectedDir, "file")}>
          <FilePlus size={15} />
        </IconBtn>
        <IconBtn label={tr("Nueva carpeta")} onClick={() => props.onCreate(selectedDir, "dir")}>
          <FolderPlus size={15} />
        </IconBtn>
        <IconBtn label={tr("Actualizar")} onClick={props.onRefresh}>
          <RefreshCw size={14} />
        </IconBtn>
        <IconBtn label={tr("Contraer todo")} onClick={() => setExpanded([])}>
          <ChevronsDownUp size={15} />
        </IconBtn>
      </div>
      <div className="min-h-0 flex-1 overflow-auto py-1 text-ui">
        <DirList
          dir=""
          depth={0}
          expanded={expanded}
          dirtyDirs={dirtyDirs}
          selectedDir={selectedDir}
          {...props}
          onToggle={toggle}
          onMenu={(e, entry) => {
            e.preventDefault();
            e.stopPropagation();
            setMenu({ x: e.clientX, y: e.clientY, entry });
          }}
          onSelectDir={setSelectedDir}
        />
      </div>
      {menu ? (
        <div
          className="fixed z-50 min-w-48 rounded-md border border-line-strong bg-popover p-1 text-ui text-ink shadow-float"
          style={{ left: Math.min(menu.x, window.innerWidth - 220), top: Math.min(menu.y, window.innerHeight - 260) }}
          role="menu"
        >
          <MenuItem icon={<FilePlus size={14} />} onClick={() => props.onCreate(dirOf(menu.entry), "file")}>
            {tr("Nuevo archivo")}
          </MenuItem>
          <MenuItem icon={<FolderPlus size={14} />} onClick={() => props.onCreate(dirOf(menu.entry), "dir")}>
            {tr("Nueva carpeta")}
          </MenuItem>
          {menu.entry ? (
            <>
              <div className="my-1 h-px bg-line" />
              <MenuItem icon={<Pencil size={14} />} onClick={() => props.onRename(menu.entry!.path)}>
                {tr("Renombrar")}
              </MenuItem>
              <MenuItem icon={<Copy size={14} />} onClick={() => void navigator.clipboard?.writeText(menu.entry!.path)}>
                {tr("Copiar ruta")}
              </MenuItem>
              <MenuItem icon={<ExternalLink size={14} />} onClick={() => void codeAction({ action: "open", path: menu.entry!.path })}>
                {tr("Abrir afuera")}
              </MenuItem>
              <div className="my-1 h-px bg-line" />
              <MenuItem icon={<Trash2 size={14} />} danger onClick={() => props.onDelete(menu.entry!.path, menu.entry!.type)}>
                {tr("Borrar")}
              </MenuItem>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} className="grid size-6 place-items-center rounded text-ink-muted hover:bg-surface-hover hover:text-ink">
      {children}
    </button>
  );
}

function MenuItem({ icon, onClick, danger, children }: { icon: React.ReactNode; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={cn("flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-surface-hover", danger && "text-danger")}>
      {icon}
      {children}
    </button>
  );
}

type DirListProps = TreeProps & {
  dir: string;
  depth: number;
  expanded: string[];
  dirtyDirs: Set<string>;
  selectedDir: string;
  onToggle: (p: string) => void;
  onMenu: (e: React.MouseEvent, entry: CodeEntry) => void;
  onSelectDir: (p: string) => void;
};

function DirList(props: DirListProps) {
  const { dir, depth, expanded, current, marks, dirtyDirs, onToggle, onOpen, onMenu, onSelectDir } = props;
  const q = useQuery({ queryKey: ["code-dir", dir], queryFn: () => listCodeDir(dir), refetchInterval: 5000 });
  if (q.isLoading) return <p className="py-1 text-meta text-ink-faint" style={{ paddingLeft: 12 + depth * 12 }}>…</p>;
  if (q.isError) return <p className="py-1 text-meta text-danger" style={{ paddingLeft: 12 + depth * 12 }}>{tr("No se pudo leer")}</p>;
  return (
    <ul role={depth ? "group" : "tree"}>
      {(q.data ?? []).map((e) => {
        const isOpen = expanded.includes(e.path);
        const mark = marks[e.path];
        const changedInside = e.type === "dir" && dirtyDirs.has(e.path);
        return (
          <li key={e.path} role="treeitem" aria-selected={current === e.path} aria-expanded={e.type === "dir" ? isOpen : undefined}>
            <button
              type="button"
              onClick={() => (e.type === "dir" ? onToggle(e.path) : (onSelectDir(e.path.split("/").slice(0, -1).join("/")), onOpen(e.path)))}
              onContextMenu={(ev) => onMenu(ev, e)}
              title={mark ? `${e.path} · ${GIT_LABEL[mark]}` : e.path}
              className={cn("flex w-full items-center gap-1.5 py-[3px] pr-2 text-left hover:bg-surface-hover", current === e.path && "bg-accent-tint/60 text-ink")}
              style={{ paddingLeft: 8 + depth * 12 }}
            >
              {e.type === "dir" ? (
                isOpen ? <ChevronDown size={14} className="shrink-0 text-ink-faint" /> : <ChevronRight size={14} className="shrink-0 text-ink-faint" />
              ) : (
                <span className="w-3.5 shrink-0" />
              )}
              {e.type === "file" ? <FileIcon name={e.name} size={15} /> : null}
              <span className={cn("min-w-0 flex-1 truncate", mark ? GIT_COLOR[mark] : changedInside ? "text-warn" : e.type === "dir" ? "text-ink" : "text-ink-muted", mark === "D" && "line-through")}>
                {e.name}
              </span>
              {e.type === "file" && props.comments[e.path] ? (
                <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-warn" title={tr("{v1} comentario(s) sin enviar", { v1: props.comments[e.path] })}>
                  <MessageSquare size={10} />
                  {props.comments[e.path]}
                </span>
              ) : null}
              {mark ? <span className={cn("shrink-0 font-mono text-[10px]", GIT_COLOR[mark])}>{mark}</span> : changedInside ? <span className="size-1.5 shrink-0 rounded-full bg-warn" /> : null}
            </button>
            {e.type === "dir" && isOpen ? <DirList {...props} dir={e.path} depth={depth + 1} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

/* ───────────── Buscar en el proyecto ───────────── */

function SearchView({ inputRef, onOpen }: { inputRef: React.RefObject<HTMLInputElement | null>; onOpen: (p: string, line?: number) => void }) {
  const [text, setText] = useState(() => store.get("buscar", ""));
  const [query, setQuery] = useState(text);
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(text);
      store.set("buscar", text);
    }, 350);
    return () => clearTimeout(t);
  }, [text]);
  const q = useQuery({ queryKey: ["code-search", query], queryFn: () => searchCode(query), enabled: query.trim().length >= 2 });
  const groups = useMemo(() => {
    const m = new Map<string, SearchHit[]>();
    for (const h of q.data?.hits ?? []) m.set(h.path, [...(m.get(h.path) ?? []), h]);
    return [...m.entries()];
  }, [q.data]);
  const [folded, setFolded] = useState<string[]>([]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center border-b border-line px-3 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{tr("Buscar")}</div>
      <div className="p-2">
        <Input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("Buscar en todo el proyecto")} aria-label={tr("Buscar en todo el proyecto")} />
        <p className="mt-1 px-0.5 text-[11px] text-ink-faint">
          {q.isFetching ? tr("Buscando…") : q.data ? tr("{length}{v2} resultados en {length2} archivos", { length: q.data.hits.length, v2: q.data.truncated ? "+" : "", length2: groups.length }) : tr("Escribí al menos 2 letras")}
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-auto pb-2 text-ui">
        {groups.map(([path, hits]) => {
          const isFolded = folded.includes(path);
          return (
            <div key={path}>
              <button
                type="button"
                onClick={() => setFolded((f) => (isFolded ? f.filter((x) => x !== path) : [...f, path]))}
                className="flex w-full items-center gap-1.5 px-2 py-1 text-left hover:bg-surface-hover"
                title={path}
              >
                {isFolded ? <ChevronRight size={14} className="text-ink-faint" /> : <ChevronDown size={14} className="text-ink-faint" />}
                <FileIcon name={path} size={14} />
                <span className="truncate text-ink">{path.split("/").pop()}</span>
                <span className="min-w-0 truncate text-[11px] text-ink-faint">{path.split("/").slice(0, -1).join("/")}</span>
                <span className="ml-auto rounded-full bg-surface-sunk px-1.5 text-[10px] text-ink-muted">{hits.length}</span>
              </button>
              {!isFolded
                ? hits.map((h, i) => (
                    <button key={i} type="button" onClick={() => onOpen(h.path, h.line)} className="flex w-full gap-2 py-0.5 pl-9 pr-2 text-left font-mono text-[12px] text-ink-muted hover:bg-surface-hover hover:text-ink">
                      <span className="w-8 shrink-0 text-right text-ink-faint">{h.line}</span>
                      <span className="truncate">{highlight(h.text.trim(), query)}</span>
                    </button>
                  ))
                : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function highlight(text: string, q: string) {
  const i = text.toLowerCase().indexOf(q.trim().toLowerCase());
  if (i < 0 || !q.trim()) return text;
  const n = q.trim().length;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-warn/40 text-ink">{text.slice(i, i + n)}</mark>
      {text.slice(i + n)}
    </>
  );
}

/* ───────────── Abrir rápido (Ctrl+P) ───────────── */

function fuzzyScore(path: string, q: string): number | null {
  const p = path.toLowerCase();
  const name = p.split("/").pop() ?? p;
  if (name.includes(q)) return 1000 + (name.startsWith(q) ? 200 : 0) - name.length;
  let j = 0;
  let score = 0;
  for (let i = 0; i < p.length && j < q.length; i++) {
    if (p[i] === q[j]) {
      score += i > 0 && (p[i - 1] === "/" || p[i - 1] === "-" || p[i - 1] === "." || p[i - 1] === "_") ? 5 : 1;
      j++;
    }
  }
  return j === q.length ? score : null;
}

function QuickOpen({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (p: string) => void }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const files = useQuery({ queryKey: ["code-files"], queryFn: listCodeFiles, enabled: open, staleTime: 15000 });
  const results = useMemo(() => {
    const all = files.data ?? [];
    const needle = q.trim().toLowerCase().replace(/\\/g, "/");
    if (!needle) return all.slice(0, 60);
    const scored: [string, number][] = [];
    for (const f of all) {
      const s = fuzzyScore(f, needle);
      if (s !== null) scored.push([f, s]);
    }
    return scored.sort((a, b) => b[1] - a[1] || a[0].length - b[0].length).slice(0, 60).map((x) => x[0]);
  }, [files.data, q]);
  const pick = (p: string | undefined) => {
    if (!p) return;
    onPick(p);
    onClose();
    setQ("");
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && (onClose(), setQ(""))}>
      <DialogContent className="top-[12%] max-w-xl translate-y-0 gap-0 overflow-hidden border border-line p-0 sm:max-w-xl" showCloseButton={false}>
        <DialogTitle className="sr-only">{tr("Abrir archivo")}</DialogTitle>
        <input
          autoFocus
          value={q}
          onChange={(e) => (setQ(e.target.value), setSel(0))}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              pick(results[sel]);
            }
          }}
          placeholder={tr("Buscar un archivo por nombre…")}
          className="h-11 w-full border-b border-line bg-transparent px-4 text-ui text-ink outline-none placeholder:text-ink-faint"
          aria-label={tr("Buscar un archivo por nombre")}
        />
        <ul className="max-h-[50vh] overflow-auto py-1" role="listbox">
          {files.isLoading ? <li className="px-4 py-2 text-meta text-ink-faint"><Loading className="text-meta" label={tr("Cargando archivos…")} /></li> : null}
          {results.map((f, i) => (
            <li key={f} role="option" aria-selected={i === sel}>
              <button
                type="button"
                onMouseEnter={() => setSel(i)}
                onClick={() => pick(f)}
                className={cn("flex w-full items-center gap-2 px-4 py-1.5 text-left text-ui", i === sel ? "bg-accent-tint/70 text-ink" : "text-ink-muted")}
              >
                <FileIcon name={f} size={15} />
                <span className="text-ink">{f.split("/").pop()}</span>
                <span className="min-w-0 truncate text-meta text-ink-faint">{f.split("/").slice(0, -1).join("/")}</span>
              </button>
            </li>
          ))}
          {!files.isLoading && !results.length ? <li className="px-4 py-2 text-meta text-ink-faint">{tr("Ningún archivo coincide.")}</li> : null}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/* ───────────── Cuadro para un nombre (crear, renombrar) ───────────── */

function NameDialog({ ask, onClose }: { ask: null | { title: string; label: string; value: string; onOk: (v: string) => Promise<void> }; onClose: () => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [prev, setPrev] = useState(ask);
  if (ask !== prev) {
    setPrev(ask);
    setValue(ask?.value ?? "");
  }
  const ok = async () => {
    const v = value.trim().replace(/\\/g, "/");
    if (!ask || !v) return;
    setBusy(true);
    try {
      await ask.onOk(v);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr("No se pudo"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={Boolean(ask)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md border border-line sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{ask?.title}</DialogTitle>
          <DialogDescription className="font-mono text-meta">{ask?.label}</DialogDescription>
        </DialogHeader>
        <Input autoFocus value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void ok()} placeholder={tr("nombre.ext o carpeta/nombre.ext")} className="font-mono" />
        <DialogFooter className="gap-2 bg-popover">
          <Button variant="ghost" onClick={onClose}>
            {tr("Cancelar")}
          </Button>
          <Button variant="primary" disabled={busy || !value.trim()} onClick={() => void ok()}>
            {tr("Aceptar")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export type { CodeFile };
