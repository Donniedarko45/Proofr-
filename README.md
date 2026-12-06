# Reach — Indian Startup Founder Outreach

> A Mapped-inspired cold-emailing and founder-matching workspace for ambitious engineers targeting India's top startups — **zero paid API keys required**.

Built for the **Proofr Founding Full-Stack Tech. Internship** assignment, **Reach** translates the transparent, connection-first UX of [Mapped](https://mpped.com) into high-signal, proof-of-work cold outreach tailored for Indian startup founders across Pre-seed, Seed, Series A/B, Growth, and Bootstrapped teams.

---

## Live Feature Highlights

- **Background Onboarding (`BackgroundView`):** Focused single-column onboarding — drag-and-drop PDF, TXT, or Markdown CV upload (`unpdf`, ≤5 MB) or raw-text Paste plus 3 quick context questions, **3 compact 1-click Indian builder personas** (*Aarav Sharma — IIT Delhi / Consumer AI & Full-Stack*, *Diya Menon — NIT Surathkal / Ex-Flipkart & Razorpay*, *Rohan Kulkarni — BITS Pilani / Ex-Postman DevTools*), a read-first **"What Reach read"** dossier summary with inline edit mode, and a live Top-3 founder preview with `<SignalMeter />`.
- **People Directory & Signal Dossier (`PeopleView` + `FounderProfileDrawer`):** **40 real Indian startups** and **62 real founders/CTOs** across **10 sectors** (`AI`, `Consumer AI`, `DevTools`, `Infrastructure`, `Fintech`, `SaaS`, `Quick-Commerce`, `Consumer`, `HealthTech`, `Career-Tech`) ranked transparently across 5 deterministic dimensions (`Education /22`, `Past Company /22`, `Skills & Stack TF-IDF /32`, `Interests /14`, `Role/Stage/Location /10`), with a 5-bar `<SignalMeter />`, `/` & `⌘K` search, `↑`/`↓`/`Enter`/`Esc` keyboard navigation, and a slide-over **Signal Dossier** drawer with live read-only DNS verification.
- **Open Draft Studio (`EmailStudioModal`):** Focused 2-pane letter composer — 4-tone segmented control (`Builder`, `Alumni`, `Product hook`, `Short`) + optional custom angle, unclipped auto-growing plain-text letter, live word count & **4 real-time quality checks** (Shared Hook, Concise Length, Zero Buzzwords, Clear CTA), sticky **Send test to myself** bar with Ethereal preview URL, and a quiet **"Why this email is true"** side panel (Shared ground checklist, full-wrapping cited facts from You & Founder, and collapsible Founder & startup context).
- **Outreach Pipeline (`OutreachView`):** Track founders across `Drafted` → `Test Sent` → `Replied` → `Interviewing` → `Archived` via **Kanban Board** or **Table** view, complete with a **48-tick pipeline activity strip**, stacked per-card history timeline, follow-up dates (`+7d` / `+14d`), inline notes, and 1-click **JSON** / **CSV** export.
- **Email Lab (`EmailLabView`):** Immediate **Live DNS & Pattern Inspector** (ranked corporate email candidates + live read-only `MX` / `SPF` / `DMARC` lookup via `node:dns/promises`), preloaded **40-startup measured benchmark** (`40/40` valid MX in `3.87s`, median `284ms`, `90%` Google Workspace, `97.5%` SPF & DMARC at `$0`), and a 3-tier **Production Cost Waterfall** (`$0` → `$5–$8` → `$20–$28` per 1,000 founders).
- **Design System & Accessibility:** Warm-neutral OKLCH `canvas → tray → card` Light & Dark themes, **`Geist` + `Geist Mono`** typography, reusable `cva` UI primitives (`src/components/ui/`), and **WCAG 2.2 AA** compliance (Skip Link, focus-trapped overlays with `Esc` focus restoration via `useModalDialog`, `≥12px` type floor, `0px` mobile overflow).
- **Zero-Key Mode + Optional Upgrades:** Runs 100% locally with zero API keys by default; optionally plug in local **Ollama** (`llama3.2`), a **BYOK** OpenAI-compatible LLM (Groq/OpenAI/Gemini), or personal **SMTP** inside **Settings** or `.env.local`.

---

## Built-In Safety Guardrail (Never Emails Real Founders)

Reach enforces a **two-layer, unbypassable server-side safety guardrail** in `POST /api/send-test` (`src/app/api/send-test/route.ts`) and `src/lib/mailer.ts` (`validateSafeTestRecipient`) before any SMTP connection is opened:

1. **All 40 curated startup domains & subdomains hard-blocked (cross-startup):** `POST /api/send-test` loads the complete curated dataset from `src/lib/data-loader.ts` and unconditionally blocks any recipient matching **any of the 40 curated startup domains (or any subdomain)** — even if the request targets a different startup — returning HTTP `403`.
2. **All 62 curated founder emails hard-blocked:** Every curated founder's inferred email from `src/lib/data-loader.ts` is merged into `knownFounderEmails` server-side and validated by `validateSafeTestRecipient`, blocking any attempt to reach a founder inbox with HTTP `403`.
3. **Mandatory `testMode: true` confirmation:** Requests missing explicit `testMode: true` are rejected with HTTP `403` inside `validateSafeTestRecipient`.
4. **Zero-Config Ethereal Live Preview:** With no SMTP configured, `POST /api/send-test` automatically provisions a free [Ethereal Email](https://ethereal.email) inbox, delivers a real MIME message tagged with `[Proofr Test · <Startup>]` and header `X-Proofr-Test-Mode: true`, and returns a clickable **live preview URL** so reviewers can inspect the exact rendered email safely.

---

## Prerequisites, Quickstart & Deployment

### Prerequisites
- **Node.js 22+** (built and verified on **Node.js 24**; `npm run verify:emails` executes `scripts/verify-emails.ts` directly via Node's native TypeScript runner).

### Local Quickstart (Zero-Key)

```bash
# 1. Install dependencies
npm install

# 2. Start the local dev server (zero env vars or API keys needed)
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — Reach loads immediately with a pre-filled builder persona, 62 ranked Indian startup founders, live DNS verification, and zero-config Ethereal test sending.

### Verification & QA Commands

```bash
npm test                # Run 63 unit tests across 7 Vitest suites
npm run typecheck       # Strict TypeScript check (tsc --noEmit)
npm run verify:emails   # Re-run live read-only DNS MX/SPF/DMARC benchmark on all 40 startups
npm run build           # Production Next.js build verification
```

### 1-Click Deploy (Vercel)

Import this repository into [Vercel](https://vercel.com/new) and click **Deploy** — **zero environment variables are required**. All API routes declare `export const runtime = "nodejs"` for native DNS (`node:dns/promises`), PDF parsing (`unpdf`), and Ethereal SMTP delivery out of the box.

---

## Tech Stack

| Layer | Technology & Version | Purpose |
| :--- | :--- | :--- |
| Framework | **Next.js `^16.5.0`** (App Router) | SSR entry + 6 Node.js API routes |
| UI Runtime | **React `^19.3.1`** & **TypeScript `^5.8.0`** | Strict typed workspace & state |
| Styling & Primitives | **Tailwind CSS `^4.3.5`**, **`class-variance-authority ^0.7.1`**, **`clsx ^2.1.1`**, **`tailwind-merge ^3.5.0`** | Warm-neutral OKLCH Light/Dark system + `cva` UI primitives |
| Typography & Icons | **`Geist` + `Geist Mono`** (`next/font/google`), **`lucide-react ^1.88.0`** | Clean editorial hierarchy & crisp iconography |
| Validation | **Zod `^4.3.0`** | Runtime domain contracts & API payload validation |
| CV Extraction | **`unpdf ^2.2.3`** | Local, zero-key PDF text extraction (≤5 MB) |
| Email Delivery & DNS | **`nodemailer ^10.6.3`**, Node **`node:dns/promises`** | Guardrailed Ethereal/SMTP test delivery & read-only MX/SPF/DMARC checks |
| Testing | **Vitest `^4.0.0`** (`@vitejs/plugin-react ^5.0.0`) | 63 unit tests across 7 core library suites |

---

## Project Structure

```text
profr/
├── docs/
│   ├── METHODOLOGY.md            # Full 9-section methodology doc (ready for Google Docs)
│   ├── SUBMISSION_NOTES.md       # Ready-to-paste Tally form answers & launch checklist
│   └── verification-sample.json  # Measured live DNS benchmark across all 40 startup domains
├── scripts/
│   └── verify-emails.ts          # CLI script for read-only MX/SPF/DMARC benchmarking
├── src/
│   ├── app/
│   │   ├── favicon.ico           # App favicon
│   │   ├── globals.css           # Warm-neutral OKLCH Light/Dark tokens & motion curves
│   │   ├── icon.svg              # Vector app icon
│   │   ├── layout.tsx            # Geist + Geist Mono fonts & zero-flash theme init
│   │   ├── page.tsx              # SSR entry hydrating startups, founders & DNS report
│   │   └── api/                  # 6 Zod-validated Node.js API routes
│   │       ├── startups/route.ts
│   │       ├── parse-cv/route.ts
│   │       ├── match/route.ts
│   │       ├── generate-email/route.ts
│   │       ├── verify-email/route.ts
│   │       └── send-test/route.ts
│   ├── components/
│   │   ├── ui/                   # Reusable cva & WCAG 2.2 AA primitives
│   │   │   ├── badge.tsx
│   │   │   ├── button.tsx
│   │   │   ├── segmented-control.tsx
│   │   │   ├── signal-meter.tsx
│   │   │   ├── tray.tsx
│   │   │   └── use-modal-dialog.ts
│   │   ├── BackgroundView.tsx    # CV upload/paste, personas, "What Reach read", Top-3 preview
│   │   ├── EmailLabView.tsx      # Live DNS & Pattern Inspector, 40-startup benchmark, Cost Waterfall
│   │   ├── EmailStudioModal.tsx  # 2-pane Open Draft Studio & "Why this email is true" side panel
│   │   ├── FounderProfileDrawer.tsx # Slide-over Signal Dossier & live DNS check
│   │   ├── Navbar.tsx            # Top navigation, theme toggle & Settings trigger
│   │   ├── OutreachView.tsx      # Kanban/Table pipeline, 48-tick strip, timelines & export
│   │   ├── PeopleView.tsx        # Ranked 62-founder directory, filters & keyboard navigation
│   │   ├── ReachWorkspace.tsx    # Client shell, skip link, state persistence & modal orchestration
│   │   ├── SettingsModal.tsx     # Optional Ollama, BYOK LLM & SMTP settings
│   │   └── Toast.tsx             # Accessible toast notification stack
│   ├── data/
│   │   └── startups.json         # 40 curated Indian startups & 62 founders/CTOs
│   └── lib/
│       ├── types.ts              # Zod domain schemas & TypeScript contracts
│       ├── data-loader.ts        # Validated dataset loader & directory filters
│       ├── cv-parser.ts          # Local PDF (unpdf) + section-aware heuristic CV extractor
│       ├── matcher.ts            # 5-dimension explainable TF-IDF + canonical overlap scorer
│       ├── email-generator.ts    # Grounded 4-tone composer + optional Ollama/BYOK upgrade
│       ├── email-quality.ts      # Real-time anti-buzzword, length, hook & CTA linter
│       ├── email-verifier.ts     # Pattern generator + read-only DNS MX/SPF/DMARC verifier
│       ├── mailer.ts             # Hardcoded safety guardrail + Ethereal / SMTP test sender
│       ├── sample-profiles.ts    # 3 one-click Indian builder personas
│       ├── storage.ts            # Browser localStorage persistence + JSON/CSV export
│       ├── utils.ts              # Class-name (`cn`), tokenization & formatting helpers
│       └── __tests__/            # 7 Vitest suites (63 automated unit tests)
└── .env.example                  # All optional env vars (none required)
```

---

## API Routes

All routes run on the Node.js runtime (`export const runtime = "nodejs"`) and validate inputs with Zod:

| Method & Route | Purpose |
| :--- | :--- |
| `GET /api/startups` | Returns the curated 40-startup / 62-founder roster with optional `sector`, `stage`, `city`, and `q` filters plus dataset stats. |
| `POST /api/parse-cv` | Accepts `multipart/form-data` (PDF/TXT/MD ≤5 MB) or JSON raw text + overrides; returns structured `UserProfile`. |
| `POST /api/match` | Scores and ranks all 62 founders against a `UserProfile` across 5 transparent dimensions with optional filters. |
| `POST /api/generate-email` | Generates a fact-grounded cold email draft (`builder`, `alumni`, `product-hook`, `concise`) with provenance facts & quality checks. |
| `POST /api/verify-email` | Generates ranked founder email patterns and performs live read-only DNS `MX`, `SPF`, and `DMARC` checks. |
| `POST /api/send-test` | Enforces the two-layer server-side safety guardrail (all 40 domains + all 62 founder emails + `testMode: true`) and delivers a tagged test email via Ethereal (default) or user SMTP. |

---

## Optional `.env.local` Configuration

**No environment variables are required to run Reach.** Copy `.env.example` to `.env.local` only if you want to enable optional external providers (or configure them per-browser inside the **Settings** modal):

```env
# Optional: Local Ollama LLM for enhanced email drafting (falls back safely to local engine)
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2

# Optional: Bring-Your-Own-Key (BYOK) OpenAI-compatible provider (Groq, OpenAI, Gemini, etc.)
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

## Documentation & Benchmarks

- **Methodology Document (Google Doc ready):** [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md) — covers Approach, Data Sourcing, Email-Finding Method & Cost/1k Analysis, Matching & Personalisation, Tools & AI Used, Tech Stack & Architecture, Unit Economics at 1k/10k MAU, Limitations & Trade-Offs, and Beyond the Product.
- **Live DNS Verification Benchmark:** [`docs/verification-sample.json`](docs/verification-sample.json) — raw measured MX, SPF, DMARC, mail provider, and latency results across all 40 Indian startup domains (`40/40` valid MX in `3.87s`, median `284ms`, `90%` Google Workspace, `97.5%` SPF & DMARC at `$0`).
- **Submission Notes & Launch Checklist:** [`docs/SUBMISSION_NOTES.md`](docs/SUBMISSION_NOTES.md) — concise Tally submission responses and deployment steps.
