import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const badgeVariants = cva(
  "tabular-data inline-flex items-center gap-1.5 border px-2 py-0.5 text-xs font-medium leading-tight whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral: "border-border bg-muted text-secondary-fg",
        brand: "border-brand/25 bg-brand-soft text-brand-ink",
        success: "border-success/25 bg-success-soft text-success-ink",
        info: "border-info/25 bg-info-soft text-info-ink",
        warning: "border-warning/30 bg-warning-soft text-warning-ink",
        danger: "border-danger/25 bg-danger-soft text-danger-ink",
        mono: "border-border bg-subtle font-mono uppercase tracking-wider text-muted-foreground",
      },
      shape: {
        pill: "rounded-full",
        tag: "rounded-lg",
      },
    },
    defaultVariants: {
      variant: "neutral",
      shape: "pill",
    },
  }
);

const DOT_COLORS: Record<
  NonNullable<VariantProps<typeof badgeVariants>["variant"]>,
  string
> = {
  neutral: "bg-muted-foreground",
  brand: "bg-brand",
  success: "bg-success",
  info: "bg-info",
  warning: "bg-warning",
  danger: "bg-danger",
  mono: "bg-muted-foreground",
};

export interface BadgeProps
  extends ComponentProps<"span">,
    VariantProps<typeof badgeVariants> {
  dot?: boolean;
}

export function Badge({
  className,
  variant = "neutral",
  shape,
  dot = false,
  children,
  ...props
}: BadgeProps) {
  const dotClass = DOT_COLORS[variant ?? "neutral"];
  return (
    <span
      className={cn(badgeVariants({ variant, shape }), className)}
      {...props}
    >
      {dot && (
        <span
          className={cn("size-1.5 shrink-0 rounded-full", dotClass)}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
