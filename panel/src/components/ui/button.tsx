"use client";

import { useEffect, useRef, useState } from "react";
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { Loader2 } from "lucide-react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * Variantes §4: primary | secondary | ghost | danger.
 * Alto 32px, texto 13/500, radio 4px. Máximo un primary por vista.
 */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded border border-transparent px-3 text-[13px] font-medium leading-[18px] whitespace-nowrap transition-[opacity,transform] duration-100 outline-none select-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent text-white hover:bg-accent-hover",
        secondary:
          "border-line-strong bg-surface text-ink hover:bg-surface-hover",
        ghost: "text-ink-muted hover:bg-surface-hover hover:text-ink",
        danger:
          "border-danger bg-transparent text-danger hover:bg-danger-tint",
        /** Alias shadcn */
        default: "bg-accent text-white hover:bg-accent-hover",
        outline:
          "border-line-strong bg-surface text-ink hover:bg-surface-hover",
        destructive:
          "border-danger bg-transparent text-danger hover:bg-danger-tint",
        link: "text-accent underline-offset-4 hover:underline",
      },
      size: {
        default: "h-control",
        sm: "h-7 px-2 text-[12px]",
        lg: "h-9 px-4",
        icon: "size-8 px-0",
        "icon-sm": "size-7 px-0",
        "icon-xs": "size-6 px-0",
        "icon-lg": "size-9 px-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  },
);

/**
 * Si `onClick` devuelve una promesa (una acción que tarda: retomar, probar, guardar…), el botón se bloquea y muestra
 * un indicador de carga hasta que termina: así no se puede repetir la acción con varios clics.
 */
function Button({
  className,
  variant = "primary",
  size = "default",
  onClick,
  disabled,
  children,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const handleClick: typeof onClick = onClick
    ? (event) => {
        if (running.current) return;
        const result = (onClick as (e: typeof event) => unknown)(event);
        if (result && typeof (result as Promise<unknown>).then === "function") {
          running.current = true;
          setPending(true);
          (result as Promise<unknown>).finally(() => {
            running.current = false;
            if (mounted.current) setPending(false);
          });
        }
      }
    : undefined;

  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }), pending && "cursor-progress [&_svg:not([data-busy])]:hidden")}
      onClick={handleClick}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      {...props}
    >
      {pending ? <Loader2 data-busy className="animate-spin" aria-hidden /> : null}
      {children}
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants };
