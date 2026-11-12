import * as React from "react";
import { cn } from "@/lib/utils";

/** Textarea alineado a Input §4. */
const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(function Textarea({ className, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      data-slot="textarea"
      className={cn(
        "min-h-20 w-full rounded border border-line-strong bg-surface px-3 py-2 text-[13px] leading-[18px] text-ink transition-[opacity] duration-100 outline-none placeholder:text-ink-faint focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger",
        className,
      )}
      {...props}
    />
  );
});

export { Textarea };
