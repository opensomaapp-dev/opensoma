import { Stack, useLocalSearchParams } from 'expo-router';
import { ErrorBox, Loading, Screen } from '@/components/ui';
import { TaskDetailContent, useTaskDetail } from '@/components/task-detail';

/** El detalle de una tarea del tablero (el contenido está en `components/task-detail.tsx`). */
export default function Tarea() {
  const { task, run } = useLocalSearchParams<{ task: string; run: string }>();
  const d = useTaskDetail(run, task);

  if (d.loading && !d.data) return <Loading />;
  if (!d.data) return <Screen padTop={false}>{d.error ? <ErrorBox text={d.error} /> : null}</Screen>;
  return (
    <Screen padTop={false} onRefresh={d.reload}>
      <Stack.Screen options={{ title: task }} />
      <TaskDetailContent data={d.data} task={task} />
    </Screen>
  );
}
