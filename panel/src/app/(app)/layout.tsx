import { AppShell } from "@/components/layout/AppShell";
import { MeetProvider } from "@/components/meet/MeetProvider";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  // Meet va arriba de todas las pantallas: una llamada de otra oficina suena estés donde estés
  return (
    <AppShell>
      <MeetProvider>{children}</MeetProvider>
    </AppShell>
  );
}
