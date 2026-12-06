import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { requireDb } from "./db/client";
import { authSchema } from "./db/schema";
import { ConfigError, getServerEnv } from "./env";
import { sendAccountEmail, transactionalMailConfigured } from "./transactional-mail";

function createAuth() {
  const env = getServerEnv();
  const db = requireDb();

  const requireVerification = env.REQUIRE_EMAIL_VERIFICATION ?? false;
  if (requireVerification && !transactionalMailConfigured()) {
    throw new ConfigError(
      "REQUIRE_EMAIL_VERIFICATION is on, but SMTP_HOST, SMTP_USER and SMTP_PASS are not set, so verification emails cannot be sent."
    );
  }

  const isProduction = env.NODE_ENV === "production";

  return betterAuth({
    appName: "Reach",
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.baseUrl,
    trustedOrigins: env.baseUrl ? [env.baseUrl] : [],
    database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      requireEmailVerification: requireVerification,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * 30,
      sendResetPassword: async ({ user, url }) => {
        await sendAccountEmail({
          to: user.email,
          subject: "Reset your Reach password",
          intro: "Someone asked to reset the password for your Reach account. The link works for 30 minutes.",
          actionLabel: "Choose a new password",
          actionUrl: url,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: transactionalMailConfigured() || !isProduction,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendAccountEmail({
          to: user.email,
          subject: "Confirm your email for Reach",
          intro: "Confirm this address to finish setting up your Reach account.",
          actionLabel: "Confirm email",
          actionUrl: url,
        });
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      // No cookie cache: every check hits the session table, so sign-out,
      // password resets and account deletion take effect immediately.
      cookieCache: { enabled: false },
    },
    user: {
      deleteUser: { enabled: true },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60 * 60, max: 5 },
        "/request-password-reset": { window: 60 * 60, max: 3 },
        "/send-verification-email": { window: 60 * 60, max: 3 },
      },
    },
    advanced: {
      useSecureCookies: isProduction,
      ipAddress: { ipAddressHeaders: ["x-forwarded-for", "x-real-ip"] },
    },
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as { __reachAuth?: Auth };

/** Better Auth instance, or null in zero-key mode. Created on first use. */
export function getAuth(): Auth | null {
  if (getServerEnv().mode !== "backend") return null;
  if (!globalForAuth.__reachAuth) globalForAuth.__reachAuth = createAuth();
  return globalForAuth.__reachAuth;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
}

/** The signed-in user for a request, or null (also null in zero-key mode). */
export async function getSessionUser(headers: Headers): Promise<SessionUser | null> {
  const auth = getAuth();
  if (!auth) return null;
  const result = await auth.api.getSession({ headers });
  if (!result?.user) return null;
  const { id, email, name, emailVerified } = result.user;
  return { id, email, name, emailVerified };
}
