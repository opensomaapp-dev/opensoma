"use client";

import { useQuery } from "@tanstack/react-query";
import { BookOpen, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Markdown } from "@/components/ui/markdown";
import { getTeamManual } from "@/lib/api/teams";
import { tr } from "@/i18n/text";

/** Baja el manual como archivo .md (para tenerlo a mano o pasárselo a alguien del equipo). */
function download(text: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * **El manual de uso** de un equipo: cómo usarlo para lo que pidió la persona y qué es cada agente, skill, regla y
 * plantilla. Lo escribe el arquitecto al armar el equipo y queda con el equipo instalado.
 */
export function ManualDoc({ text, fileName }: { text: string; fileName: string }) {
  return (
    <section className="rounded-container border border-line bg-panel">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-6 py-3">
        <BookOpen size={16} className="text-accent" aria-hidden />
        <p className="min-w-0 flex-1 text-meta text-ink-muted">{tr("Cómo usar el equipo para tu pedido, y qué hace cada agente, skill, regla y plantilla. Queda guardado con el equipo: lo abrís cuando quieras desde Equipos.")}</p>
        <Button size="sm" variant="secondary" onClick={() => download(text, fileName)}>
          <Download aria-hidden /> {tr("Descargar")}
        </Button>
      </div>
      <div className="px-6 py-5">
        <Markdown text={text} />
      </div>
    </section>
  );
}

/** El manual de un equipo instalado, en una ventana (desde Equipos). */
export function ManualDialog({ team, open, onOpenChange }: { team: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const q = useQuery({ queryKey: ["team-manual", team], queryFn: () => getTeamManual(team), enabled: open, staleTime: 60_000 });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(860px,calc(100vh-2rem))] w-[min(860px,calc(100vw-2rem))] max-w-none flex-col gap-0 p-0 sm:max-w-none">
        <DialogHeader className="border-b border-line px-6 py-4">
          <DialogTitle>{tr("Manual de uso de {team}", { team })}</DialogTitle>
          <DialogDescription>{tr("Lo escribió el arquitecto al armar el equipo, para tu pedido.")}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {q.isLoading ? (
            <p className="flex items-center gap-2 p-4 text-ui text-ink-muted">
              <Loader2 size={15} className="animate-spin" aria-hidden /> {tr("Cargando…")}
            </p>
          ) : q.data?.content ? (
            <ManualDoc text={q.data.content} fileName={`manual-${team}.md`} />
          ) : (
            <p className="p-4 text-ui text-ink-muted">{tr("Este equipo no tiene manual.")}</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
