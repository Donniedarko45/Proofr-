"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { describeAuthError, getAuthClient } from "@/lib/auth-client";

export function ResetPasswordForm({
  token,
  linkError,
}: {
  token: string | null;
  linkError: string | null;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(
    linkError || !token ? "This reset link is invalid or has expired. Ask for a new one from the sign-in screen." : null
  );
  const [done, setDone] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    if (password.length < 10) return setError("Use at least 10 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setPending(true);
    setError(null);
    const { error: authError } = await getAuthClient().resetPassword({ newPassword: password, token });
    setPending(false);
    if (authError) return setError(describeAuthError(authError));
    setDone(true);
  };

  return (
    <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-elevated)]">
      <h1 className="text-[20px] font-semibold tracking-[-0.02em] text-foreground">Choose a new password</h1>
      {done ? (
        <div className="mt-3 space-y-4">
          <p role="status" className="text-sm text-secondary-fg">
            Password updated. You were signed out everywhere else for safety.
          </p>
          <Link href="/" className="inline-flex text-sm font-medium text-foreground underline underline-offset-2">
            Back to Reach and sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label htmlFor="new-password" className="mb-1.5 block text-xs font-medium text-secondary-fg">
              New password
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={!token}
              className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm"
            />
          </div>
          <div>
            <label htmlFor="confirm-password" className="mb-1.5 block text-xs font-medium text-secondary-fg">
              Repeat it
            </label>
            <input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              disabled={!token}
              className="reach-input h-10 w-full rounded-lg px-3 text-base sm:h-9 sm:text-sm"
            />
          </div>
          {error && (
            <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger-ink">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" className="w-full" disabled={pending || !token}>
            {pending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            Update password
          </Button>
        </form>
      )}
    </div>
  );
}
