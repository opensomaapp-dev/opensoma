"use client";

import { Toaster as Sonner } from "sonner";

/** Toast §4: inferior derecha, 5 s, Deshacer en acciones reversibles. */
export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      duration={5000}
      closeButton
      toastOptions={{
        classNames: {
          toast:
            "rounded-lg border border-line bg-popover text-ink shadow-float text-[13px]",
          title: "text-ink font-medium",
          description: "text-ink-muted",
          actionButton: "bg-accent text-white",
          cancelButton: "bg-surface-sunk text-ink-muted",
        },
      }}
    />
  );
}
