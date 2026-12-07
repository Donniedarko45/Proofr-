"use client";

import { AlertCircle, CheckCircle2, ExternalLink, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastVariant = "success" | "info" | "error";

export interface ToastAction {
  label: string;
  onClick?: () => void;
  href?: string;
}

export interface ToastInput {
  title: string;
  description?: string;
  variant?: ToastVariant;
  action?: ToastAction;
  durationMs?: number;
}

export interface ToastItem extends ToastInput {
  id: string;
  variant: ToastVariant;
  exiting?: boolean;
}

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
  onPause?: (id: string) => void;
  onResume?: (id: string) => void;
}

export function ToastStack({
  toasts,
  onDismiss,
  onPause,
  onResume,
}: ToastStackProps) {
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed inset-x-4 top-16 z-[60] flex flex-col gap-2 sm:inset-x-auto sm:bottom-auto sm:right-5 sm:top-16 sm:w-[calc(100vw-2.5rem)] sm:max-w-[380px]"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.variant === "success"
            ? CheckCircle2
            : toast.variant === "error"
              ? AlertCircle
              : Info;

        const iconColor =
          toast.variant === "success"
            ? "text-success-ink"
            : toast.variant === "error"
              ? "text-danger-ink"
              : "text-info-ink";

        return (
          <div
            key={toast.id}
            data-exiting={toast.exiting ? "true" : "false"}
            role={toast.variant === "error" ? "alert" : "status"}
            onMouseEnter={() => onPause?.(toast.id)}
            onMouseLeave={() => onResume?.(toast.id)}
            onFocus={() => onPause?.(toast.id)}
            onBlur={() => onResume?.(toast.id)}
            className="toast-item pointer-events-auto flex items-start gap-2.5 rounded-xl border border-border bg-card px-3.5 py-3 shadow-[var(--shadow-elevated)]"
          >
            <Icon
              className={cn("mt-0.5 size-4 shrink-0", iconColor)}
              aria-hidden="true"
            />

            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold leading-snug text-foreground">
                {toast.title}
              </div>
              {toast.description && (
                <p className="mt-0.5 text-xs leading-relaxed text-secondary-fg">
                  {toast.description}
                </p>
              )}
              {toast.action && (
                <div className="mt-1.5">
                  {toast.action.href ? (
                    <a
                      href={toast.action.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-ink hover:underline"
                    >
                      {toast.action.label}
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        toast.action?.onClick?.();
                        onDismiss(toast.id);
                      }}
                      className="cursor-pointer text-xs font-semibold text-brand-ink hover:underline"
                    >
                      {toast.action.label}
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="pressable inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover-muted hover:text-foreground sm:size-7"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
