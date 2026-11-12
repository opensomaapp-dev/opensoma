import { Tabs } from 'expo-router';
import { C } from '@/constants/theme';
import { TabBar } from '@/components/tab-bar';
import { useSession } from '@/lib/session';
import { usePoll } from '@/lib/use-poll';
import type { PersonQuestion } from '@/lib/types';

export default function TabsLayout() {
  const { api, project } = useSession();
  // Cuántas consultas esperan respuesta (número en la pestaña)
  const { data } = usePoll(() => api<{ items: PersonQuestion[] }>('GET', '/api/questions'), 15_000);
  const pending = data?.items.length ?? 0;

  return (
    <Tabs key={project?.id ?? 'abierto'} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: C.bg } }} tabBar={(props) => <TabBar {...props} badges={{ questions: pending }} />}>
      <Tabs.Screen name="index" options={{ title: 'Inicio' }} />
      <Tabs.Screen name="chat" options={{ title: 'Chat' }} />
      <Tabs.Screen name="new" options={{ title: 'Nueva' }} />
      <Tabs.Screen name="questions" options={{ title: 'Consultas' }} />
      <Tabs.Screen name="more" options={{ title: 'Más' }} />
    </Tabs>
  );
}
