"use client";

import type { HTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * A bar pinned to the bottom of the viewport for actions on a selection or
 * progress of background work. Sits above the mobile tab bar.
 *
 * Rendered into <body> so an animated (transformed) ancestor can't turn
 * `position: fixed` into "fixed to that ancestor". Only render it in response to
 * client state (never on the server's first render).
 */
export function FloatingBar({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-3 md:bottom-6">
      <div
        {...props}
        className={cn(
          "animate-fade-up pointer-events-auto flex w-full max-w-xl items-center gap-2 rounded-2xl border border-border bg-card py-2.5 pl-4 pr-2.5 shadow-[var(--shadow-elevated)]",
          className
        )}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}
