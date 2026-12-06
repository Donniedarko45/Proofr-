"use client";

import { createAuthClient } from "better-auth/react";

type AuthClient = ReturnType<typeof createAuthClient>;

let client: AuthClient | null = null;

/** Better Auth browser client, created on first use so it never runs during SSR. */
export function getAuthClient(): AuthClient {
  if (!client) {
    client = createAuthClient({ baseURL: window.location.origin });
  }
  return client;
}

export interface AccountUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

/** Turn a Better Auth error into a sentence a person can act on. */
export function describeAuthError(error: { message?: string; status?: number; code?: string } | null | undefined): string {
  if (!error) return "Something went wrong. Please try again.";
  if (error.status === 429) return "Too many attempts. Wait a minute and try again.";
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "That email and password don't match an account.";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "An account with this email already exists. Sign in instead.";
    case "PASSWORD_TOO_SHORT":
      return "Use at least 10 characters for your password.";
    case "EMAIL_NOT_VERIFIED":
      return "Confirm your email first. We sent you a link when you signed up.";
    case "INVALID_PASSWORD":
      return "That password isn't right.";
    case "INVALID_TOKEN":
      return "This reset link is invalid or has expired. Ask for a new one.";
    default:
      return error.message || "Something went wrong. Please try again.";
  }
}
