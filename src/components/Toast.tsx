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
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed bottom-[72px] right-4 z-[60] flex w-[calc(100vw-2rem)] max-w-[360px] flex-col gap-2 md:bottom-5 md:right-5"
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
            ? "text-[var(--sem-success)]"
            : toast.variant === "error"
              ? "text-[var(--sem-danger)]"
              : "text-[var(--accent-ink)]";

        return (
          <div
            key={toast.id}
            data-exiting={toast.exiting ? "true" : "false"}
            role={toast.variant === "error" ? "alert" : "status"}
            className="toast-item pointer-events-auto flex items-start gap-2.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--surface-card)] px-3.5 py-3 shadow-[var(--shadow-elevated)]"
          >
            <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", iconColor)} />

            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold leading-snug text-[var(--ink-primary)]">
                {toast.title}
              </div>
              {toast.description && (
                <p className="mt-0.5 text-[12px] leading-snug text-[var(--ink-secondary)]">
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
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--accent-ink)] hover:underline"
                    >
                      {toast.action.label}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        toast.action?.onClick?.();
                        onDismiss(toast.id);
                      }}
                      className="text-[12px] font-semibold text-[var(--accent-ink)] hover:underline"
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
              className="pressable shrink-0 rounded-md p-1 text-[var(--ink-muted)] hover-muted hover:text-[var(--ink-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
