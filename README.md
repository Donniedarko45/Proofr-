# Reach

**Local-first founder discovery, deterministic matching, DNS verification, and grounded cold-email workspace for the Indian startup ecosystem.**

Reach parses a candidate's CV locally, scores and ranks 62 founders across 40 Indian startups using a transparent 5-dimension model, verifies corporate mail infrastructure via read-only DNS, drafts fact-grounded outreach with provenance citations, and tracks replies through a local pipeline. It runs out of the box on Node.js with zero required API keys or external services.

Set `DATABASE_URL` and Reach switches to **backend mode**: email/password accounts, Postgres storage that syncs a user's profile, drafts and outreach across devices, encrypted per-user secrets, and database-backed rate limits. Without it, nothing changes.

---

## Capabilities

- **Local CV Parsing & Profile Extraction (`BackgroundView`):** Parses uploaded PDF, TXT, or Markdown resumes locally via `unpdf` (up to 5 MB) or raw pasted text alongside 3 built-in Indian engineering personas, rendering an editable structured profile and live top-3 founder preview.
- **Ranked Founder Directory & Signal Dossier (`PeopleView`, `FounderProfileDrawer`):** Indexes 40 curated Indian startups and 62 founders/CTOs across 10 sectors and scores every match transparently across 5 deterministic dimensions (`Education /22`, `Past Company /22`, `Skills & Stack TF-IDF /32`, `Interests /14`, `Role/Stage/Location /10`), with `/` and `⌘K` search, keyboard navigation, and a slide-over dossier drawer.
- **Fact-Grounded Email Studio (`EmailStudioModal`):** Two-pane plain-text letter composer supporting 4 tones (`Builder`, `Alumni`, `Product hook`, `Short`) and custom angles, backed by real-time quality checks (shared hook, concise length, zero buzzwords, clear CTA) and a provenance sidebar mapping every claim to cited candidate and founder facts.
- **Batch Drafting & Review Queue (`PeopleView`, `useDraftBatch`, `EmailStudioModal`):** Tick founders (or *Select top 10*) and draft up to 25 emails in one go, three requests at a time against `/api/generate-email`, with a progress bar you can stop and a single `Retry-After` wait if the server rate-limits. A *1 of N* queue then opens: approve into Outreach (`⌘/Ctrl+Enter`), skip, go back, or discard, with the founder's dossier beside each draft. Edits are kept when you skip or close, and nothing is sent.
- **Live Read-Only DNS Email Lab (`EmailLabView`):** Generates ranked corporate email pattern candidates and runs live read-only `MX`, `SPF`, and `DMARC` lookups via `node:dns/promises`, paired with a preloaded 40-startup measured benchmark (`40/40` valid MX in `3.87s`, `284ms` median latency, `90%` Google Workspace, `97.5%` SPF & DMARC at `$0`) and a 3-tier verification cost waterfall.
- **Outreach Pipeline Tracker (`OutreachView`):** Manages outreach across `Drafted`, `Test Sent`, `Replied`, `Interviewing`, and `Archived` in Kanban or Table layouts with a 48-tick activity strip, per-card event timelines, `+7d`/`+14d` follow-up reminders, notes, and one-click JSON/CSV export.
- **Design System & Accessibility:** Warm-neutral OKLCH light/dark theme tokens (`Geist` + `Geist Mono`), reusable `cva` primitives (`src/components/ui/`), and WCAG 2.2 AA semantics including skip links, focus-trapped dialogs with `Esc` restoration (`useModalDialog`), and zero horizontal mobile overflow.

---

## Quickstart

### Prerequisites

- **Node.js 22+** (verified on Node.js 24; `npm run verify:emails` executes `scripts/verify-emails.ts` using Node's native TypeScript runner).

### Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Reach boots with a preloaded builder profile, 62 ranked founders, live DNS inspection, and zero-config Ethereal test delivery without any environment variables.

### Verification & QA Scripts

```bash
npm test                # Run 105 unit tests across 10 Vitest suites (+11 Postgres integration tests, see below)
npm run typecheck       # Strict TypeScript type-check (tsc --noEmit)
npm run verify:emails   # Run live read-only DNS MX/SPF/DMARC benchmark across all 40 startups
npm run build           # Production Next.js build
```

### Deployment

Import the repository into [Vercel](https://vercel.com/new) and deploy with **zero required environment variables**. Every API route explicitly declares `export const runtime = "nodejs"` for native DNS resolution (`node:dns/promises`), PDF text extraction (`unpdf`), and Ethereal/SMTP transport. To deploy with accounts, follow [Backend mode](#backend-mode-accounts--postgres).

---

## Backend Mode (Accounts + Postgres)

Backend mode turns on when `DATABASE_URL` is set. It then **requires** `BETTER_AUTH_SECRET` and `SECRETS_ENCRYPTION_KEY` and refuses to start without them, so a half-configured deploy fails loudly instead of running insecurely.

### Run it locally

Requires Docker for the bundled Postgres 17 (any Postgres 14+ works).

```bash
npm run db:up             # Start Postgres on localhost:5433
npm run secrets:generate  # Print BETTER_AUTH_SECRET and SECRETS_ENCRYPTION_KEY
```

Create `.env.local` with the two printed values and the database URL:

```env
DATABASE_URL=postgres://reach:reach@localhost:5433/reach
BETTER_AUTH_SECRET=...
SECRETS_ENCRYPTION_KEY=...
```

```bash
npm run db:migrate        # Apply SQL migrations from ./drizzle (idempotent)
npm run db:seed           # Load the 40 startups / 62 founders into Postgres (idempotent upsert)
npm run dev
```

A **Sign in** button appears in the top bar. Without SMTP configured, verification and password-reset links are printed to the dev server log. `.env.example` documents every optional variable.

### Deploy it

1. Create a Postgres database (Neon, Supabase, or any managed Postgres) and copy its **pooled** connection string.
2. Run `npm run secrets:generate` locally and keep the output out of git.
3. In the Vercel project settings, add `DATABASE_URL`, `BETTER_AUTH_SECRET` and `SECRETS_ENCRYPTION_KEY`. Add `BETTER_AUTH_URL` if you serve the app from a custom domain, and `SMTP_*` so users get verification and password-reset emails (production refuses to send them otherwise).
4. Run migrations and the seed against the production database once, and again whenever the schema or dataset changes:
   ```bash
   DATABASE_URL="<production url>" npm run db:migrate
   DATABASE_URL="<production url>" npm run db:seed
   ```
5. Deploy, then check `GET /api/health`. It returns `{"ok":true,"mode":"backend","database":"ok",...}`, or HTTP `503` if the database is unreachable.

### What the backend adds

- **Accounts** ([Better Auth](https://www.better-auth.com)): email/password with 10–128 character passwords, 30-day sessions checked against the database on every request (sign-out, password reset and deletion take effect immediately), password reset, optional required email verification, and self-service account deletion that cascades to all user data.
- **Synced workspace:** profile, drafts (up to 500) and outreach records (up to 1,000) are stored per user in Postgres. The client saves changes in the background (debounced and retried, with a sync indicator), and on first sign-in moves any guest work from the browser into the account, where existing account data wins.
- **Encrypted secrets:** BYOK API keys and SMTP passwords are encrypted with AES-256-GCM, bound to the user and field, and are never returned to the browser. Settings only report whether a secret is saved.
- **Rate limits:** per user (or per IP when signed out) fixed windows stored in Postgres, for example 60 drafts per minute and 5 test sends per 10 minutes, returning HTTP `429` with `Retry-After`. Sign-in and sign-up have their own stricter limits.
- **Directory from Postgres:** the founder directory is read from the database (cached for 60 seconds), falling back to the bundled JSON if the table is empty or the database is unreachable.
- **Operations:** structured JSON request logs with request IDs, generic error responses that carry the request ID, same-origin checks on every write, security headers, and `/api/health`.

### Integration tests

```bash
npm run db:up
DATABASE_URL=postgres://reach:reach@localhost:5433/reach npm run db:migrate
TEST_DATABASE_URL=postgres://reach:reach@localhost:5433/reach npm test
```

The 11 integration tests in `src/server/__tests__/backend.integration.test.ts` exercise accounts, isolation between users, sync, encryption at rest, rate limits and account deletion against a real database. They are skipped when `TEST_DATABASE_URL` is unset.

---

## Outbound Safety Guardrails

`POST /api/send-test` (`src/app/api/send-test/route.ts`) and `validateSafeTestRecipient` (`src/lib/mailer.ts`) enforce a strict dry-run and test-send boundary before any SMTP socket is opened:

- **Mandatory `testMode: true`:** Requests without an explicit `testMode: true` flag are rejected with HTTP `403`.
- **Cross-startup domain & subdomain blocklist:** All 40 curated startup domains (and any subdomain) are loaded server-side from `src/lib/data-loader.ts` and unconditionally rejected with HTTP `403`.
- **Founder address blocklist:** Every curated founder's inferred corporate email is merged into the server-side blocklist and rejected with HTTP `403`.
- **Zero-config Ethereal MIME preview:** When custom SMTP credentials are omitted, test sends automatically provision an ephemeral [Ethereal Email](https://ethereal.email) inbox, wrap the payload with test-mode headers and subject tags, and return a clickable preview URL for inspecting the rendered MIME message.
- **No open relay:** A user's own SMTP account can only send test emails to that account's own address (its login or From address). The server's SMTP account only sends to `SMTP_USER`, `SMTP_FROM` and `SMTP_ALLOWED_RECIPIENTS`; test sends to anyone else go to Ethereal. SMTP ports are limited to 465, 587 and 2525.
- **No server-side request forgery:** User-supplied Ollama and BYOK endpoints must use HTTPS, and they and SMTP hosts must resolve to public addresses. The checked IP is pinned for the connection so DNS rebinding can't swap it, LLM redirects are refused and responses are size-capped. Outside production, HTTP and private addresses are allowed so a local Ollama works (`ALLOW_PRIVATE_NETWORK_TARGETS`).

---

## Tech Stack

| Layer | Packages | Role |
| :--- | :--- | :--- |
| Framework | `next ^16.5.0` (App Router) | SSR entry point and Node.js API routes |
| UI & Language | `react ^19.3.1`, `react-dom ^19.3.1`, `typescript ^5.8.0` | Strictly typed client workspace and server loaders |
| Styling | `tailwindcss ^4.3.5`, `class-variance-authority ^0.7.1`, `clsx ^2.1.1`, `tailwind-merge ^3.5.0` | OKLCH light/dark design tokens and composable UI primitives |
| Typography & Icons | `Geist` / `Geist Mono` (`next/font/google`), `lucide-react ^1.88.0` | Interface typography and icon system |
| Validation | `zod ^4.3.0` | Runtime domain contracts and API request validation |
| Document Parsing | `unpdf ^2.2.3` | Local PDF text extraction (up to 5 MB) |
| Mail & DNS | `nodemailer ^10.6.3`, `node:dns/promises` | Guardrailed Ethereal/SMTP test delivery and read-only MX/SPF/DMARC checks |
| Backend (optional) | `pg`, `drizzle-orm`, `drizzle-kit`, `better-auth` | Postgres storage, SQL migrations, accounts and sessions |
| Testing | `vitest ^4.0.0`, `@vitejs/plugin-react ^5.0.0` | 105 unit tests across 10 suites, plus 11 Postgres integration tests |

---

## API Reference

All endpoints run on the Node.js runtime (`export const runtime = "nodejs"`) with Zod payload validation:

| Endpoint | Description |
| :--- | :--- |
| `GET /api/startups` | Returns the 40-startup / 62-founder dataset with optional `sector`, `stage`, `city`, and `q` filters plus aggregate stats. |
| `POST /api/parse-cv` | Accepts `multipart/form-data` (PDF/TXT/MD ≤5 MB) or JSON raw text with overrides; returns a structured `UserProfile`. |
| `POST /api/match` | Scores and ranks all 62 founders against a `UserProfile` across 5 transparent dimensions with optional directory filters. |
| `POST /api/generate-email` | Generates a fact-grounded cold email (`builder`, `alumni`, `product-hook`, `concise`) with provenance citations and lint checks. |
| `POST /api/verify-email` | Produces ranked founder email pattern candidates and runs live read-only DNS `MX`, `SPF`, and `DMARC` resolution. |
| `POST /api/send-test` | Enforces `testMode: true` and the server-side domain/founder blocklists (HTTP `403`), then delivers a previewable test email via Ethereal or custom SMTP. |
| `GET /api/health` | Reports mode (`zero-key` or `backend`), database status, directory source and build version. HTTP `503` if the database is down. |

Backend mode adds these (all require a session; writes must be same-origin):

| Endpoint | Description |
| :--- | :--- |
| `GET, POST /api/auth/*` | Better Auth: sign up, sign in, sign out, session, password reset, email verification, account deletion. |
| `GET /api/me/workspace` | The signed-in user's profile, drafts, outreach records and settings (secrets redacted). |
| `POST /api/me/import` | Moves guest browser data into the account; existing account data wins. |
| `PUT /api/me/profile` | Saves the profile. |
| `PUT, DELETE /api/me/drafts/:founderId` | Saves or removes one draft. |
| `PUT, DELETE /api/me/outreach/:id` | Saves or removes one outreach record (`409` for a second record for the same founder). |
| `GET, PUT /api/me/settings` | Reads or saves LLM/SMTP settings. A secret given as a string replaces the saved one, `null` clears it, and omitting it keeps it. |

---

## Project Structure

```text
reach/
├── docs/
│   ├── METHODOLOGY.md            # Architecture, matching model, email-finding benchmarks & unit economics
│   └── verification-sample.json  # Measured DNS MX/SPF/DMARC benchmark across all 40 startup domains
├── drizzle/                      # SQL migrations generated by drizzle-kit (backend mode)
├── scripts/
│   ├── verify-emails.ts          # CLI runner for read-only MX/SPF/DMARC benchmarking
│   ├── db-migrate.ts             # Apply migrations (npm run db:migrate)
│   ├── db-seed.ts                # Upsert the founder directory into Postgres (npm run db:seed)
│   └── generate-secrets.ts       # Print fresh auth and encryption secrets
├── src/
│   ├── app/
│   │   ├── globals.css           # OKLCH light/dark tokens and motion utilities
│   │   ├── layout.tsx            # Geist + Geist Mono font loading and zero-flash theme script
│   │   ├── page.tsx              # SSR entry hydrating startups, founders, and DNS benchmark data
│   │   ├── reset-password/       # Password reset page (backend mode)
│   │   └── api/
│   │       ├── startups/route.ts
│   │       ├── parse-cv/route.ts
│   │       ├── match/route.ts
│   │       ├── generate-email/route.ts
│   │       ├── verify-email/route.ts
│   │       ├── send-test/route.ts
│   │       ├── health/route.ts
│   │       ├── auth/[...all]/route.ts # Better Auth handler (backend mode)
│   │       └── me/               # Per-user workspace, import and settings routes (backend mode)
│   ├── components/
│   │   ├── ui/                   # Composable cva primitives (badge, button, floating-bar, segmented-control, signal-meter, tray, use-modal-dialog)
│   │   ├── AccountMenu.tsx       # Sign-in button, account menu with sync status, account deletion
│   │   ├── AuthDialog.tsx        # Sign in, create account and forgot-password dialog
│   │   ├── BackgroundView.tsx    # CV upload/paste, personas, structured dossier, top-3 preview
│   │   ├── EmailLabView.tsx      # Live DNS inspector, 40-startup benchmark, cost waterfall
│   │   ├── EmailStudioModal.tsx  # Two-pane letter composer, provenance sidebar and review-queue controls
│   │   ├── FounderProfileDrawer.tsx # Slide-over founder dossier with live DNS check
│   │   ├── Navbar.tsx            # Top bar, theme toggle, and settings trigger
│   │   ├── OutreachView.tsx      # Kanban/Table tracker, activity strip, timelines, JSON/CSV export
│   │   ├── PeopleView.tsx        # Ranked 62-founder directory, filters, keyboard navigation, batch selection
│   │   ├── ReachWorkspace.tsx    # Workspace shell, state persistence, modal orchestration
│   │   ├── SettingsModal.tsx     # Optional Ollama, BYOK LLM, and SMTP configuration
│   │   ├── SignalField.tsx       # Animated dot-grid page background
│   │   ├── Toast.tsx             # Accessible toast notification stack
│   │   ├── useAccountWorkspace.ts # Session, guest import and background sync to the account
│   │   └── useDraftBatch.ts      # Cancellable batch drafting, three requests at a time
│   ├── data/
│   │   └── startups.json         # 40 curated Indian startups and 62 founders/CTOs
│   ├── lib/
│   │   ├── types.ts              # Zod schemas and TypeScript domain contracts
│   │   ├── data-loader.ts        # Validated dataset loader and directory filters
│   │   ├── cv-parser.ts          # Local PDF (unpdf) and section-aware heuristic CV extractor
│   │   ├── matcher.ts            # 5-dimension deterministic TF-IDF and canonical overlap scorer
│   │   ├── email-generator.ts    # Grounded 4-tone composer with optional Ollama/BYOK upgrade
│   │   ├── email-quality.ts      # Real-time hook, length, buzzword, and CTA linter
│   │   ├── draft-queue.ts        # Batch size, starting tone, rank order and pending-review helpers
│   │   ├── email-verifier.ts     # Corporate email pattern ranker and read-only DNS verifier
│   │   ├── mailer.ts             # Server-side recipient guardrail and Ethereal/SMTP test transport
│   │   ├── sample-profiles.ts    # Built-in Indian builder personas
│   │   ├── storage.ts            # Browser localStorage persistence and JSON/CSV exporters
│   │   ├── account-types.ts      # Zod contracts for account settings and workspace sync
│   │   ├── auth-client.ts        # Better Auth browser client
│   │   ├── workspace-sync.ts     # Diffs local state into per-item API saves
│   │   ├── utils.ts              # Class-name (`cn`), tokenization, and formatting helpers
│   │   └── __tests__/            # 8 Vitest test suites
│   └── server/                   # Server-only code (never bundled for the browser)
│       ├── env.ts                # Validated configuration; picks zero-key or backend mode
│       ├── api.ts                # Route wrapper: logging, auth, rate limits, same-origin, errors
│       ├── auth.ts               # Better Auth setup
│       ├── db/                   # Drizzle schema and pooled Postgres client
│       ├── directory.ts          # Founder directory from Postgres, with bundled fallback
│       ├── workspace.ts          # Per-user profile, drafts and outreach storage
│       ├── user-settings.ts      # Per-user LLM/SMTP settings with encrypted secrets
│       ├── secrets.ts            # AES-256-GCM encryption for stored secrets
│       ├── net-guard.ts          # SSRF protection: public-address checks and DNS pinning
│       ├── safe-http.ts          # Guarded outbound HTTP for LLM calls
│       ├── rate-limit.ts         # Postgres and in-memory fixed-window rate limits
│       └── __tests__/            # Security, route wrapper and Postgres integration tests
├── docker-compose.yml            # Local Postgres for backend mode
├── drizzle.config.ts             # drizzle-kit configuration
└── .env.example                  # Every optional server variable, documented
```

---

## Optional Configuration

No environment variables are required to run Reach. Local Ollama drafting, a Bring-Your-Own-Key (BYOK) OpenAI-compatible LLM and personal SMTP for test sends are configured per user in the in-app **Settings** dialog (kept in the browser for guests, encrypted in the account when signed in).

Server-side variables live in [`.env.example`](.env.example); copy it to `.env.local`. They cover backend mode (`DATABASE_URL` and its two required secrets, `BETTER_AUTH_URL`, `DB_POOL_MAX`, `REQUIRE_EMAIL_VERIFICATION`, `ALLOW_PRIVATE_NETWORK_TARGETS`) and the server SMTP account (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_ALLOWED_RECIPIENTS`).

---

## Technical Documentation

- [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) — Architecture, matching model, email-finding benchmarks & unit economics.
- [`docs/verification-sample.json`](docs/verification-sample.json) — Raw measured DNS `MX`, `SPF`, `DMARC`, mail provider, and latency results across all 40 Indian startup domains.
