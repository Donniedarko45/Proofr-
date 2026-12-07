"use client";

import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "pressable inline-flex shrink-0 cursor-pointer select-none items-center justify-center whitespace-nowrap rounded-lg font-medium tracking-[-0.008em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-primary-foreground shadow-[var(--shadow-card)] hover:bg-primary-hover",
        brand:
          "bg-brand text-brand-foreground shadow-[var(--shadow-card)] hover:bg-brand-hover",
        secondary:
          "border border-border bg-card text-foreground shadow-[var(--shadow-card)] hover:border-border-strong hover:bg-subtle",
        ghost: "text-secondary-fg hover:bg-muted hover:text-foreground",
        danger:
          "bg-danger text-white shadow-[var(--shadow-card)] hover:opacity-90",
      },
      size: {
        sm: "min-h-[44px] px-3 text-xs gap-1.5 sm:min-h-0 sm:h-8",
        md: "h-11 px-4 text-sm gap-2 sm:h-9",
        lg: "h-11 px-5 text-sm gap-2 sm:h-10",
        icon: "size-11 sm:size-8",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "md",
    },
  }
);

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants>;

export function Button({
  className,
  variant,
  size,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
