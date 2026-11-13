import { Notifications } from './expo-go';

/** pc: de qué PC vino el aviso (las versiones viejas de opensoma no lo mandan: null = la que se mira). */
type Tapped = { runId: string; key: string; pc: string | null; project: { id: string; nombre: string } | null } | null;

/** Corrida del último aviso que se tocó (para abrirla). En Expo Go no hay avisos: siempre null. */
export const useTappedRun: () => Tapped = Notifications
  ? function useTappedRunNative() {
      const N = Notifications!;
      const tapped = N.useLastNotificationResponse();
      const runId = tapped?.notification.request.content.data?.corrida;
      if (!tapped || typeof runId !== 'string' || tapped.actionIdentifier !== N.DEFAULT_ACTION_IDENTIFIER) return null;
      const data = tapped.notification.request.content.data ?? {};
      const project = typeof data.proyecto === 'string' ? { id: data.proyecto, nombre: String(data.proyectoNombre ?? 'Proyecto') } : null;
      const pc = typeof data.pc === 'string' ? data.pc : null;
      return { runId, key: tapped.notification.request.identifier, pc, project };
    }
  : () => null;
