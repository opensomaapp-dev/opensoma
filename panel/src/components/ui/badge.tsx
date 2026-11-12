import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * Badge de estado §4: 11px/500, padding 2×8, radio 4px.
 * ok | warn | danger | neutral — siempre con palabra, nunca solo color.
 */
const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center rounded px-2 py-0.5 text-[11px] font-medium leading-4 whitespace-nowrap",
  {
    variants: {
      variant: {
        ok: "bg-ok-tint text-ok",
        warn: "bg-warn-tint text-warn",
        danger: "bg-danger-tint text-danger",
        neutral: "bg-neutral-tint text-ink-muted",
        default: "bg-accent-tint text-accent-text",
        secondary: "bg-neutral-tint text-ink-muted",
        destructive: "bg-danger-tint text-danger",
        outline: "border border-line text-ink",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  },
);

function Badge({
  className,
  variant = "neutral",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  });
}

export { Badge, badgeVariants };
