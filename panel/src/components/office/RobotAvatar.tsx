"use client";

import { useEffect, useRef } from "react";
import type { OfficeWorld } from "@/lib/office/engine";
import { lookFor, looksOf, vosLook } from "@/lib/office/draw";
import { ensureLook, loadLightPack, portrait, VOS_KEY } from "@/lib/office/people";
import { useOfficeLooks } from "@/lib/hooks/office-style";
import { tr } from "@/i18n/text";

/**
 * El agente de un rol como imagen chica (la misma persona, vestida como en la oficina), para las fichas: el pizarrón
 * de tareas y su detalle. Mientras carga, un círculo con el color del rol. `active`: está trabajando ahora (la imagen
 * late). (Se llama `RobotAvatar` porque los agentes antes eran robots.)
 */
export function RobotAvatar({ world, role, size = 28, active = false }: { world: OfficeWorld; role: string; size?: number; active?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const color = looksOf(world, role).body;
  const { looks } = useOfficeLooks();
  const dressed = JSON.stringify(looks[role] ?? null);
  // El aspecto que le toca depende del orden del rol en el equipo: se redibuja si cambia el equipo
  const team = [...new Set(world.actors.map((a) => a.role))].join("|");

  useEffect(() => {
    let alive = true;
    void loadLightPack().then(async (pack) => {
      // (las imágenes de cada persona se cargan cuando hacen falta: se esperan antes de dibujar el retrato)
      const look = pack ? lookFor(world, role, looks, pack) : null;
      if (pack && look) await ensureLook(pack, look);
      const canvas = ref.current;
      const ctx = canvas?.getContext("2d");
      if (!alive || !canvas || !ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (pack && look && portrait(ctx, pack, look, canvas.width, canvas.height)) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(canvas.width / 2, canvas.height / 2, canvas.width * 0.32, 0, Math.PI * 2);
      ctx.fill();
    });
    return () => {
      alive = false;
    };
    // `team` cubre el cambio de orden de los roles; `world` es el mismo objeto mientras dura la sesión
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, size, color, team, dressed]);

  return (
    // Solo la imagen (sin círculo de fondo ni anillo); si está trabajando ahora, late
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }} title={active ? tr("{role} (trabajando ahora)", { role }) : role}>
      <canvas ref={ref} aria-label={role} role="img" style={{ width: size, height: size }} className={active ? "animate-pulse" : undefined} />
    </span>
  );
}

/** Vos (la persona), como imagen chica: el mismo personaje de saco que aparece junto a tu puerta en la oficina. */
export function VosAvatar({ size = 28 }: { size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // (vestido como lo dejó la persona)
  const { looks } = useOfficeLooks();
  const dressed = JSON.stringify(looks[VOS_KEY] ?? null);
  useEffect(() => {
    let alive = true;
    void loadLightPack().then(async (pack) => {
      const look = vosLook(null, looks, pack);
      if (pack) await ensureLook(pack, look);
      const canvas = ref.current;
      const ctx = canvas?.getContext("2d");
      if (!alive || !canvas || !ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (pack && portrait(ctx, pack, look, canvas.width, canvas.height)) return;
      // Mientras carga: un círculo dorado (el color de tu puerta)
      ctx.fillStyle = "#f6c945";
      ctx.beginPath();
      ctx.arc(canvas.width / 2, canvas.height / 2, canvas.width * 0.32, 0, Math.PI * 2);
      ctx.fill();
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, dressed]);
  return <canvas ref={ref} role="img" aria-label={tr("Vos")} title={tr("Vos")} style={{ width: size, height: size }} className="shrink-0" />;
}
