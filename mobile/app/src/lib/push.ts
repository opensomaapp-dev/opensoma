import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import type { Link } from './link';
import { sendPushToken } from './api';
import { Notifications } from './expo-go';

/** Canal de Android de los avisos (el puente manda con channelId "avisos"). */
const CHANNEL = 'avisos';

if (Platform.OS !== 'web' && Notifications) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

/**
 * Pide permiso para los avisos y le dice al puente a dónde mandarlos. Devuelve el motivo si no se pudo (emulador, sin
 * permiso, app sin proyecto de EAS…): la app funciona igual, solo que sin avisos push.
 */
export async function registerPush(link: Link): Promise<string | null> {
  if (Platform.OS === 'web') return 'Los avisos push son para la app del celular.';
  if (!Notifications) return 'Estás probando con Expo Go, que no tiene avisos push: instalá la app (APK) para recibirlos.';
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Avisos del equipo',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
    });
  }
  if (!Device.isDevice) return 'Los avisos push necesitan un celular de verdad (no un emulador).';
  const { status: current } = await Notifications.getPermissionsAsync();
  let status = current;
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return 'No diste permiso para los avisos: activalo en los ajustes del celular.';
  const projectId = Constants?.expoConfig?.extra?.eas?.projectId ?? Constants?.easConfig?.projectId;
  if (!projectId) return 'Esta versión de la app no tiene configurados los avisos push (falta el proyecto de EAS).';
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    await sendPushToken(link, data);
    return null;
  } catch (err) {
    return `No se pudieron activar los avisos: ${err instanceof Error ? err.message : String(err)}`;
  }
}
