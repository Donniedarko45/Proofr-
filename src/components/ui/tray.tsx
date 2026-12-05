import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function Tray({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-border/70 bg-tray p-1.5",
        className
      )}
      {...props}
    />
  );
}

export function TrayHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 px-3 py-2",
        className
      )}
      {...props}
    />
  );
}

export function TrayCard({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card shadow-[var(--shadow-card)]",
        className
      )}
      {...props}
    />
  );
}

export function TrayFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 px-3 py-2.5",
        className
      )}
      {...props}
    />
  );
}
