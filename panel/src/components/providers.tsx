"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { useState, type ReactNode } from "react";
import { ShortcutProvider } from "@/components/shortcuts/shortcut-context";
import { CommandPalette } from "@/components/shortcuts/CommandPalette";
import { ShortcutsHelp } from "@/components/shortcuts/ShortcutsHelp";
import { VivoProvider } from "@/lib/live/live";

export function AppProviders({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      }),
  );

  return (
    <NuqsAdapter>
      <QueryClientProvider client={client}>
        {/* Avisos de cambios del proyecto: las pantallas se actualizan cuando algo cambia, no preguntando a cada rato */}
        <VivoProvider>
          <ShortcutProvider>
            {children}
            <CommandPalette />
            <ShortcutsHelp />
          </ShortcutProvider>
        </VivoProvider>
      </QueryClientProvider>
    </NuqsAdapter>
  );
}
