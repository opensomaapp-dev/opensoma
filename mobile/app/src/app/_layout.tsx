import { useEffect, useRef } from 'react';
import { DarkTheme, Stack, ThemeProvider, router } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { C } from '@/constants/theme';
import { SessionProvider, useSession } from '@/lib/session';
import { registerPush } from '@/lib/push';
import { useTappedRun } from '@/lib/notification-tap';

SplashScreen.preventAutoHideAsync();

// Siempre oscuro: la app tiene un solo tema, pensado para el modo medianoche
const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: C.bg, card: C.bg, text: C.ink, border: 'transparent', primary: C.brand } };

export default function RootLayout() {
  return (
    <ThemeProvider value={theme}>
      <SessionProvider>
        <Nav />
      </SessionProvider>
      <StatusBar style="light" />
    </ThemeProvider>
  );
}

function Nav() {
  const { link, links, adding, switchPc, project, setProject } = useSession();
  const tapped = useTappedRun();
  // Aviso de otra PC: primero se pasa a esa PC y, ya con ella, al proyecto y la corrida
  const pendingTap = useRef<typeof tapped>(null);

  useEffect(() => {
    if (link !== undefined) SplashScreen.hideAsync();
  }, [link]);

  // El aviso puede ser de otro proyecto: primero se pasa a ese proyecto
  async function openTapped(t: NonNullable<typeof tapped>) {
    if (t.project && t.project.id !== project?.id) await setProject(t.project);
    router.push({ pathname: '/run/[id]', params: { id: t.runId } });
  }

  // Avisos push de todas las PCs vinculadas (si se puede; la app funciona igual sin ellos)
  const pcs = links.map((l) => l.pc).join(',');
  useEffect(() => {
    for (const l of links) registerPush(l);
  }, [pcs]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tocar un aviso abre esa corrida
  useEffect(() => {
    if (!link || !tapped) return;
    if (tapped.pc && tapped.pc !== link.pc && links.some((l) => l.pc === tapped.pc)) {
      pendingTap.current = tapped;
      switchPc(tapped.pc);
      return;
    }
    openTapped(tapped);
    // Solo por aviso nuevo (o al terminar de leer los vínculos): cambiar de PC no lo vuelve a abrir
  }, [tapped?.key, Boolean(link)]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ya en la PC del aviso
  useEffect(() => {
    const t = pendingTap.current;
    if (!link || !t || t.pc !== link.pc) return;
    pendingTap.current = null;
    openTapped(t);
  }, [link?.pc]); // eslint-disable-line react-hooks/exhaustive-deps

  if (link === undefined) return null;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: C.bg },
        headerShadowVisible: false,
        headerTintColor: C.ink,
        headerTitleStyle: { fontWeight: '800' },
        contentStyle: { backgroundColor: C.bg },
        animation: 'slide_from_right',
        // La app es vertical; solo la Oficina va de costado (por eso `app.json` permite las dos orientaciones)
        orientation: 'portrait',
      }}>
      <Stack.Protected guard={Boolean(link) && !adding}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="run/[id]" options={{ title: '' }} />
        <Stack.Screen name="run/agent" options={{ title: '' }} />
        <Stack.Screen name="task/[task]" options={{ title: 'Tarea', presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="chat/new" options={{ title: 'Nuevo chat', presentation: 'modal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="chat/[id]" options={{ title: '' }} />
        <Stack.Screen name="architect/index" options={{ title: 'Armar el equipo con IA' }} />
        <Stack.Screen name="architect/[id]" options={{ title: 'Propuesta' }} />
        <Stack.Screen name="integrations" options={{ title: 'Integraciones' }} />
        <Stack.Screen name="sessions" options={{ title: 'Sesiones' }} />
        <Stack.Screen name="consumption/index" options={{ title: 'Consumo de IA' }} />
        <Stack.Screen name="tools" options={{ title: 'Herramientas de IA' }} />
        <Stack.Screen name="floors" options={{ title: 'Pisos' }} />
        {/* El juego: a pantalla completa y con el celular de costado */}
        <Stack.Screen name="building" options={{ headerShown: false, orientation: 'landscape', statusBarHidden: true, navigationBarHidden: true, animation: 'fade', contentStyle: { backgroundColor: '#dcebfa' } }} />
        <Stack.Screen name="office" options={{ headerShown: false, orientation: 'landscape', statusBarHidden: true, navigationBarHidden: true, animation: 'fade', contentStyle: { backgroundColor: '#0b1220' } }} />
      </Stack.Protected>
      <Stack.Protected guard={!link || adding}>
        <Stack.Screen name="link" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}
