# Reach

**Local-first founder discovery, deterministic matching, DNS verification, and grounded cold-email workspace for the Indian startup ecosystem.**

Reach parses a candidate's CV locally, scores and ranks 62 founders across 40 Indian startups using a transparent 5-dimension model, verifies corporate mail infrastructure via read-only DNS, drafts fact-grounded outreach with provenance citations, and tracks replies through a local pipeline. It runs out of the box on Node.js with zero required API keys or external services.

---

## Capabilities

- **Local CV Parsing & Profile Extraction (`BackgroundView`):** Parses uploaded PDF, TXT, or Markdown resumes locally via `unpdf` (up to 5 MB) or raw pasted text alongside 3 built-in Indian engineering personas, rendering an editable structured profile and live top-3 founder preview.
- **Ranked Founder Directory & Signal Dossier (`PeopleView`, `FounderProfileDrawer`):** Indexes 40 curated Indian startups and 62 founders/CTOs across 10 sectors and scores every match transparently across 5 deterministic dimensions (`Education /22`, `Past Company /22`, `Skills & Stack TF-IDF /32`, `Interests /14`, `Role/Stage/Location /10`), with `/` and `⌘K` search, keyboard navigation, and a slide-over dossier drawer.
- **Fact-Grounded Email Studio (`EmailStudioModal`):** Two-pane plain-text letter composer supporting 4 tones (`Builder`, `Alumni`, `Product hook`, `Short`) and custom angles, backed by real-time quality checks (shared hook, concise length, zero buzzwords, clear CTA) and a provenance sidebar mapping every claim to cited candidate and founder facts.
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
npm test                # Run 66 unit tests across 7 Vitest suites
npm run typecheck       # Strict TypeScript type-check (tsc --noEmit)
npm run verify:emails   # Run live read-only DNS MX/SPF/DMARC benchmark across all 40 startups
npm run build           # Production Next.js build
```

### Deployment

Import the repository into [Vercel](https://vercel.com/new) and deploy with **zero required environment variables**. Every API route explicitly declares `export const runtime = "nodejs"` for native DNS resolution (`node:dns/promises`), PDF text extraction (`unpdf`), and Ethereal/SMTP transport.

---

## Outbound Safety Guardrails

`POST /api/send-test` (`src/app/api/send-test/route.ts`) and `validateSafeTestRecipient` (`src/lib/mailer.ts`) enforce a strict dry-run and test-send boundary before any SMTP socket is opened:

- **Mandatory `testMode: true`:** Requests without an explicit `testMode: true` flag are rejected with HTTP `403`.
- **Cross-startup domain & subdomain blocklist:** All 40 curated startup domains (and any subdomain) are loaded server-side from `src/lib/data-loader.ts` and unconditionally rejected with HTTP `403`.
- **Founder address blocklist:** Every curated founder's inferred corporate email is merged into the server-side blocklist and rejected with HTTP `403`.
- **Zero-config Ethereal MIME preview:** When custom SMTP credentials are omitted, test sends automatically provision an ephemeral [Ethereal Email](https://ethereal.email) inbox, wrap the payload with test-mode headers and subject tags, and return a clickable preview URL for inspecting the rendered MIME message.

---

## Tech Stack

| Layer | Packages | Role |
| :--- | :--- | :--- |
| Framework | `next ^16.5.0` (App Router) | SSR entry point and 6 Node.js API routes |
| UI & Language | `react ^19.3.1`, `react-dom ^19.3.1`, `typescript ^5.8.0` | Strictly typed client workspace and server loaders |
| Styling | `tailwindcss ^4.3.5`, `class-variance-authority ^0.7.1`, `clsx ^2.1.1`, `tailwind-merge ^3.5.0` | OKLCH light/dark design tokens and composable UI primitives |
| Typography & Icons | `Geist` / `Geist Mono` (`next/font/google`), `lucide-react ^1.88.0` | Interface typography and icon system |
| Validation | `zod ^4.3.0` | Runtime domain contracts and API request validation |
| Document Parsing | `unpdf ^2.2.3` | Local PDF text extraction (up to 5 MB) |
| Mail & DNS | `nodemailer ^10.6.3`, `node:dns/promises` | Guardrailed Ethereal/SMTP test delivery and read-only MX/SPF/DMARC checks |
| Testing | `vitest ^4.0.0`, `@vitejs/plugin-react ^5.0.0` | 66 unit tests across 7 core library suites |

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

---

## Project Structure

```text
reach/
├── docs/
│   ├── METHODOLOGY.md            # Architecture, matching model, email-finding benchmarks & unit economics
│   └── verification-sample.json  # Measured DNS MX/SPF/DMARC benchmark across all 40 startup domains
├── scripts/
│   └── verify-emails.ts          # CLI runner for read-only MX/SPF/DMARC benchmarking
├── src/
│   ├── app/
│   │   ├── globals.css           # OKLCH light/dark tokens and motion utilities
│   │   ├── layout.tsx            # Geist + Geist Mono font loading and zero-flash theme script
│   │   ├── page.tsx              # SSR entry hydrating startups, founders, and DNS benchmark data
│   │   └── api/
│   │       ├── startups/route.ts
│   │       ├── parse-cv/route.ts
│   │       ├── match/route.ts
│   │       ├── generate-email/route.ts
│   │       ├── verify-email/route.ts
│   │       └── send-test/route.ts
│   ├── components/
│   │   ├── ui/                   # Composable cva primitives (badge, button, segmented-control, signal-meter, tray, use-modal-dialog)
│   │   ├── BackgroundView.tsx    # CV upload/paste, personas, structured dossier, top-3 preview
│   │   ├── EmailLabView.tsx      # Live DNS inspector, 40-startup benchmark, cost waterfall
│   │   ├── EmailStudioModal.tsx  # Two-pane letter composer and provenance sidebar
│   │   ├── FounderProfileDrawer.tsx # Slide-over founder dossier with live DNS check
│   │   ├── Navbar.tsx            # Top bar, theme toggle, and settings trigger
│   │   ├── OutreachView.tsx      # Kanban/Table tracker, activity strip, timelines, JSON/CSV export
│   │   ├── PeopleView.tsx        # Ranked 62-founder directory, filters, keyboard navigation
│   │   ├── ReachWorkspace.tsx    # Workspace shell, state persistence, modal orchestration
│   │   ├── SettingsModal.tsx     # Optional Ollama, BYOK LLM, and SMTP configuration
│   │   └── Toast.tsx             # Accessible toast notification stack
│   ├── data/
│   │   └── startups.json         # 40 curated Indian startups and 62 founders/CTOs
│   └── lib/
│       ├── types.ts              # Zod schemas and TypeScript domain contracts
│       ├── data-loader.ts        # Validated dataset loader and directory filters
│       ├── cv-parser.ts          # Local PDF (unpdf) and section-aware heuristic CV extractor
│       ├── matcher.ts            # 5-dimension deterministic TF-IDF and canonical overlap scorer
│       ├── email-generator.ts    # Grounded 4-tone composer with optional Ollama/BYOK upgrade
│       ├── email-quality.ts      # Real-time hook, length, buzzword, and CTA linter
│       ├── email-verifier.ts     # Corporate email pattern ranker and read-only DNS verifier
│       ├── mailer.ts             # Server-side recipient guardrail and Ethereal/SMTP test transport
│       ├── sample-profiles.ts    # Built-in Indian builder personas
│       ├── storage.ts            # Browser localStorage persistence and JSON/CSV exporters
│       ├── utils.ts              # Class-name (`cn`), tokenization, and formatting helpers
│       └── __tests__/            # 7 Vitest test suites (66 unit tests)
└── .env.example                  # Optional provider configuration template
```

---

## Optional Configuration

No environment variables are required to run Reach. Copy `.env.example` to `.env.local` (or configure per-browser inside **Settings**) only if you want to enable local Ollama drafting, a Bring-Your-Own-Key (BYOK) OpenAI-compatible LLM, or personal SMTP delivery for test sends:

```env
# Optional: Local Ollama endpoint for LLM-assisted drafting (falls back to deterministic engine)
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2

# Optional: BYOK OpenAI-compatible provider (OpenAI, Groq, Gemini, etc.)
LLM_API_BASE_URL=https://api.openai.com/v1
LLM_API_KEY=
LLM_MODEL=gpt-4o-mini

# Optional: Personal SMTP for test delivery (omit to use zero-config Ethereal preview URLs)
SMTP_HOST=smtp.ethereal.email
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM="Your Name <you@example.com>"
```

---

## Technical Documentation

- [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) — Architecture, matching model, email-finding benchmarks & unit economics.
- [`docs/verification-sample.json`](docs/verification-sample.json) — Raw measured DNS `MX`, `SPF`, `DMARC`, mail provider, and latency results across all 40 Indian startup domains.
