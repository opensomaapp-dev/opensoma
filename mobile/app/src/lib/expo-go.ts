import Constants, { ExecutionEnvironment } from 'expo-constants';

/**
 * ¿Corre dentro de Expo Go (la app para probar)? Ahí no hay avisos push en Android: el módulo de notificaciones ni
 * se carga, porque falla al importarlo.
 */
export const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

type NotificationsModule = typeof import('expo-notifications');

/** El módulo de notificaciones, o null en Expo Go. */
// Se carga con require para que en Expo Go ni se importe
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const Notifications: NotificationsModule | null = inExpoGo ? null : require('expo-notifications');
