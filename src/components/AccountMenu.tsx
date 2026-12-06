"use client";

import { Cloud, CloudOff, Loader2, LogIn, LogOut, Trash2, X } from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import type { AccountStatus, SyncState } from "@/components/useAccountWorkspace";
import { Button } from "@/components/ui/button";
import { useModalDialog } from "@/components/ui/use-modal-dialog";
import type { AccountUser } from "@/lib/auth-client";
import { getInitials } from "@/lib/utils";

interface AccountMenuProps {
  status: AccountStatus;
  user: AccountUser | null;
  syncState: SyncState;
  onSignIn: () => void;
  onSignOut: () => Promise<void>;
  onDeleteAccount: (password: string) => Promise<string | null>;
}

const SYNC_COPY: Record<SyncState, string> = {
  saved: "All changes saved",
  saving: "Saving…",
  error: "Offline — retrying",
};

export function AccountMenu({
  status,
  user,
  syncState,
  onSignIn,
  onSignOut,
  onDeleteAccount,
}: AccountMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  if (status === "disabled") return null;

  if (status === "loading" || status === "entering") {
    return (
      <span
        className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground sm:size-8"
        role="status"
        aria-label="Loading account"
      >
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      </span>
    );
  }

  if (status === "guest" || !user) {
    return (
      <button
        type="button"
        onClick={onSignIn}
        aria-label="Sign in"
        className="pressable hover-border inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-secondary-fg shadow-[var(--shadow-card)] hover:text-foreground sm:h-8 sm:px-2.5"
      >
        <LogIn className="size-4 sm:size-3.5" aria-hidden="true" />
        <span className="hidden sm:inline" aria-hidden="true">
          Sign in
        </span>
      </button>
    );
  }

  const SyncIcon = syncState === "error" ? CloudOff : Cloud;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        aria-expanded={menuOpen}
        aria-controls={menuId}
        aria-label={`Account: ${user.email}. ${SYNC_COPY[syncState]}`}
        className="pressable hover-border relative inline-flex size-11 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-xs font-semibold text-foreground shadow-[var(--shadow-card)] sm:size-8"
      >
        {getInitials(user.name || user.email)}
        <span
          aria-hidden="true"
          className={
            syncState === "error"
              ? "absolute -right-0.5 -top-0.5 size-2 rounded-full bg-danger ring-2 ring-card"
              : syncState === "saving"
                ? "absolute -right-0.5 -top-0.5 size-2 animate-pulse rounded-full bg-warning ring-2 ring-card"
                : "absolute -right-0.5 -top-0.5 size-2 rounded-full bg-success ring-2 ring-card"
          }
        />
      </button>

      {menuOpen && (
        <div
          id={menuId}
          className="animate-fade-up absolute right-0 top-[calc(100%+6px)] z-50 w-64 overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-elevated)]"
        >
          <div className="border-b border-border px-3.5 py-3">
            <p className="truncate text-sm font-medium text-foreground">{user.name}</p>
            <p className="truncate font-mono text-xs text-muted-foreground">{user.email}</p>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-secondary-fg" role="status">
              <SyncIcon className="size-3.5" aria-hidden="true" />
              {SYNC_COPY[syncState]}
            </p>
          </div>
          <div className="p-1">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                void onSignOut();
              }}
              className="hover-muted flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-foreground"
            >
              <LogOut className="size-4 text-muted-foreground" aria-hidden="true" />
              Sign out
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                setDeleteOpen(true);
              }}
              className="hover-muted flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-danger-ink"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Delete account…
            </button>
          </div>
        </div>
      )}

      <DeleteAccountDialog
        open={deleteOpen}
        email={user.email}
        onClose={() => setDeleteOpen(false)}
        onConfirm={onDeleteAccount}
      />
    </div>
  );
}

function DeleteAccountDialog({
  open,
  email,
  onClose,
  onConfirm,
}: {
  open: boolean;
  email: string;
  onClose: () => void;
  onConfirm: (password: string) => Promise<string | null>;
}) {
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useModalDialog({ open, onClose });
  const baseId = useId();

  useEffect(() => {
    if (open) {
      setPassword("");
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(await onConfirm(password));
    setPending(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={`${baseId}-title`}
      aria-describedby={`${baseId}-desc`}
    >
      <div className="animate-backdrop-in fixed inset-0 bg-black/45 backdrop-blur-[2px]" onClick={onClose} aria-hidden="true" />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="animate-modal-in relative z-10 w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-[var(--shadow-elevated)] outline-none"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id={`${baseId}-title`} className="text-lg font-semibold tracking-[-0.02em] text-foreground">
            Delete your account?
          </h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>
        <p id={`${baseId}-desc`} className="mt-1.5 text-sm leading-relaxed text-secondary-fg">
          This permanently removes {email} with its profile, drafts, outreach history and saved keys.
          It can&apos;t be undone.
        </p>
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label htmlFor={`${baseId}-pw`} className="mb-1.5 block text-xs font-medium text-secondary-fg">
              Confirm with your password
            </label>
            <input
              id={`${baseId}-pw`}
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm"
            />
          </div>
          {error && (
            <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger-ink">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={pending || !password}>
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Delete account
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
