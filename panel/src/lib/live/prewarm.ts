import { getProjectRoot } from "@/lib/fs/packs-fs";
import { consumptionOf } from "@/lib/fs/consumption";
import { installedToolsAsync, toolsOverviewAsync } from "@/lib/fs/tools-overview";
import { vigia } from "./watcher";

/**
 * Lo que tarda, calculado apenas arranca el panel (ver `instrumentation.ts`): la revisión de las herramientas (hasta
 * ~50 s, sale de lo guardado en disco y se renueva por detrás), las instaladas y el consumo. Y el vigía de cambios.
 * Cualquier falla acá se ignora: la pantalla lo vuelve a pedir y ahí se ve el error.
 */
export async function precalentar() {
  const root = getProjectRoot();
  try {
    vigia(root);
  } catch {}
  await Promise.allSettled([installedToolsAsync(), consumptionOf(root), toolsOverviewAsync()]);
}
