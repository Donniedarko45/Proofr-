"use client";

import { Loader2, X } from "lucide-react";
import { type FormEvent, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { useModalDialog } from "@/components/ui/use-modal-dialog";
import { describeAuthError, getAuthClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

type Mode = "sign-in" | "sign-up" | "forgot";

interface AuthDialogProps {
  open: boolean;
  onClose: () => void;
  /** Called after a successful sign-in or sign-up that created a session. */
  onSignedIn: () => void;
}

const COPY: Record<Mode, { title: string; subtitle: string; submit: string }> = {
  "sign-in": {
    title: "Sign in to Reach",
    subtitle: "Your profile, drafts and outreach follow you to any device.",
    submit: "Sign in",
  },
  "sign-up": {
    title: "Create your account",
    subtitle: "Anything you've done in this browser moves into your account.",
    submit: "Create account",
  },
  forgot: {
    title: "Reset your password",
    subtitle: "We'll email you a link to choose a new one.",
    submit: "Send reset link",
  },
};

export function AuthDialog({ open, onClose, onSignedIn }: AuthDialogProps) {
  const [mode, setMode] = useState<Mode>("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const dialogRef = useModalDialog({ open, onClose });
  const baseId = useId();
  const ids = {
    title: `${baseId}-title`,
    name: `${baseId}-name`,
    email: `${baseId}-email`,
    password: `${baseId}-password`,
    error: `${baseId}-error`,
  };

  useEffect(() => {
    if (open) {
      setError(null);
      setNotice(null);
      setPassword("");
    }
  }, [open]);

  if (!open) return null;

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError(null);
    setNotice(null);
    const client = getAuthClient();
    try {
      if (mode === "sign-in") {
        const { error: authError } = await client.signIn.email({ email, password });
        if (authError) return setError(describeAuthError(authError));
        onSignedIn();
        onClose();
      } else if (mode === "sign-up") {
        const { data, error: authError } = await client.signUp.email({
          email,
          password,
          name: name.trim() || email.split("@")[0],
        });
        if (authError) return setError(describeAuthError(authError));
        if (data?.token) {
          onSignedIn();
          onClose();
        } else {
          setNotice(`Check ${email} for a link to confirm your account, then sign in.`);
          setMode("sign-in");
        }
      } else {
        const { error: authError } = await client.requestPasswordReset({
          email,
          redirectTo: "/reset-password",
        });
        if (authError) return setError(describeAuthError(authError));
        // Same message whether or not the account exists.
        setNotice(`If ${email} has an account, a reset link is on its way.`);
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  };

  const copy = COPY[mode];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={ids.title}
    >
      <div
        className="animate-backdrop-in fixed inset-0 bg-black/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="animate-modal-in relative z-10 w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-elevated)] outline-none"
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5">
          <div>
            <h2
              id={ids.title}
              className="text-[20px] font-semibold leading-[1.15] tracking-[-0.02em] text-foreground"
            >
              {copy.title}
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-secondary-fg">{copy.subtitle}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 px-5 pb-5 pt-4" noValidate>
          {mode === "sign-up" && (
            <div>
              <label htmlFor={ids.name} className="mb-1.5 block text-xs font-medium text-secondary-fg">
                Name
              </label>
              <input
                id={ids.name}
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm"
              />
            </div>
          )}
          <div>
            <label htmlFor={ids.email} className="mb-1.5 block text-xs font-medium text-secondary-fg">
              Email
            </label>
            <input
              id={ids.email}
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-describedby={error ? ids.error : undefined}
              className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm"
            />
          </div>
          {mode !== "forgot" && (
            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <label htmlFor={ids.password} className="text-xs font-medium text-secondary-fg">
                  Password
                </label>
                {mode === "sign-in" && (
                  <button
                    type="button"
                    onClick={() => switchMode("forgot")}
                    className="cursor-pointer text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <input
                id={ids.password}
                type="password"
                required
                minLength={10}
                autoComplete={mode === "sign-up" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-describedby={error ? ids.error : undefined}
                className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm"
              />
              {mode === "sign-up" && (
                <p className="mt-1.5 text-xs text-muted-foreground">At least 10 characters.</p>
              )}
            </div>
          )}

          {error && (
            <p id={ids.error} role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger-ink">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="rounded-lg bg-success-soft px-3 py-2 text-xs text-success-ink">
              {notice}
            </p>
          )}

          <Button type="submit" variant="primary" className="w-full" disabled={pending}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {copy.submit}
          </Button>

          <p className={cn("text-center text-xs text-muted-foreground")}>
            {mode === "sign-in" ? (
              <>
                New to Reach?{" "}
                <button type="button" onClick={() => switchMode("sign-up")} className="cursor-pointer font-medium text-foreground underline-offset-2 hover:underline">
                  Create an account
                </button>
              </>
            ) : (
              <>
                Have an account?{" "}
                <button type="button" onClick={() => switchMode("sign-in")} className="cursor-pointer font-medium text-foreground underline-offset-2 hover:underline">
                  Sign in
                </button>
              </>
            )}
          </p>
        </form>
      </div>
    </div>
  );
}
